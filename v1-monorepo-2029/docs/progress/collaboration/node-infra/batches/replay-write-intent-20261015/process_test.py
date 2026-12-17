"""Actual Linux checkpoint intent cut points, real signed fixture and CLI reopen."""
import json
import os
import pathlib
import selectors
import signal
import subprocess
import sys
import time

binary, boot_test, workspace, fixture_file = sys.argv[1:]
workspace=pathlib.Path(workspace)
fixture=json.loads(pathlib.Path(fixture_file).read_text(encoding="utf-8"))
config=workspace/"bootstrap.json"
config.write_text(json.dumps(fixture["scenarios"][0]["config"],separators=(",",":")),encoding="utf-8")
os.chmod(config,0o600)
children=[]
cuts=[]
events=[]
refusals=[]

def child(command,env=None):
    err=open(workspace/("replay-child-%d.stderr"%len(children)),"wb")
    p=subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=err,env=env,bufsize=0)
    children.append((p,err))
    return p

def event(p):
    deadline=time.monotonic()+15
    sel=selectors.DefaultSelector()
    sel.register(p.stdout,selectors.EVENT_READ)
    try:
        while time.monotonic()<deadline:
            assert sel.select(max(0,deadline-time.monotonic())),"event timeout"
            line=p.stdout.readline()
            assert line,"process stopped before observation"
            if line.startswith(b"{"):return json.loads(line)
        raise AssertionError("no event")
    finally:sel.close()

def args(root):
    return [binary,"-data-dir",str(root),"-listen","127.0.0.1:0","-network-id","11"*32,"-chain-id-le","22"*32,"-genesis-hash","33"*32]

def refused(command,reason):
    r=subprocess.run(command,capture_output=True,timeout=15)
    stderr=r.stderr.decode(errors="replace")
    assert r.returncode!=0 and not r.stdout,"pending operation produced startup ACK"
    assert "unresolved or invalid checkpoint write intent" in stderr,stderr
    refusals.append({"reason":reason,"exitCode":r.returncode,"stderr":stderr})

def start(command):
    p=child(command);e=event(p)
    assert e["event"]=="infra_started" and not e["chainInitialized"] and p.poll() is None
    events.append(e)
    return p,e

def stop(p):
    p.terminate();assert p.wait(timeout=10)==0

try:
    stages=["replay_before_intent","replay_intent_ack","replay_db_ack","replay_checked","replay_success_ack","replay_clean_closed"]
    for stage in stages:
        root=workspace/stage
        env=dict(os.environ,SUPERFAST_PUBLIC_TEST_REPLAY_ROOT=str(root),SUPERFAST_PUBLIC_TEST_REPLAY_CUT=stage,SUPERFAST_PUBLIC_TEST_REPLAY_FIXTURE=fixture_file)
        p=child([boot_test,"-test.run=^TestReplayWriteProcessHelper$","-test.v"],env)
        cut=event(p)
        assert cut["event"]=="replay_write_cut" and cut["stage"]==stage
        p.kill();assert p.wait(timeout=10)==-signal.SIGKILL
        command=args(root)
        if stage=="replay_before_intent":
            assert not (root/"infra-replay-writes-v1.log").exists()
            p,e=start(command)
            assert e["storage"]["recovery"]=="unclean_restart" and "developmentRecovery" not in e
            stop(p)
            cut["result"]="no_intent_no_checkpoint_write"
        elif stage=="replay_clean_closed":
            p,e=start(command+["-development-bootstrap",str(config)])
            assert e["storage"]["recovery"]=="clean_restart"
            assert e["developmentRecovery"]["revision"]=="2"
            assert e["developmentRecovery"]["localStateId"]==fixture["scenarios"][0]["states"][1]["stateID"]
            assert not e["developmentRecovery"]["fundsAuthorized"]
            # This second run performs only an exact no-op checkpoint: a crash
            # does not create a fresh unresolved intent or erase the prior proof.
            p.kill();assert p.wait(timeout=10)==-signal.SIGKILL
            p,reopened=start(command+["-development-bootstrap",str(config)])
            assert reopened["storage"]["recovery"]=="unclean_restart"
            assert reopened["developmentRecovery"]["localStateId"]==e["developmentRecovery"]["localStateId"]
            stop(p)
            cut["result"]="exact_clean_completion_then_read_only_unclean_restart"
        else:
            refused(command,stage)
            refused(command,"repeat "+stage)
            cut["result"]="pending_refused_even_if_target_complete"
        cuts.append(cut)
    print(json.dumps({"result":"passed","cuts":cuts,"actualSIGKILLs":7,"actualStartupAcks":len(events),"actualRefusals":len(refusals),"events":events,"refusals":refusals,"physicalPowerLossTested":False},indent=2))
finally:
    for p,err in children:
        if p.poll() is None:p.kill();p.wait(timeout=10)
        err.close()
