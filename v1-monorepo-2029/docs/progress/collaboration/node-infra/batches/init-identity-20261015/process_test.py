"""Actual Linux SIGKILL at each initialization boundary; public IDs/log data only."""
import hashlib
import json
import os
import pathlib
import selectors
import signal
import subprocess
import sys
import time

binary, boot_test, workspace, fixture_file = sys.argv[1:]
workspace = pathlib.Path(workspace)
children, cuts, events, refusals = [], [], [], []

def child(command, env=None):
    error_file = open(workspace / ("init-child-%d.stderr" % len(children)), "wb")
    p = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=error_file, env=env, bufsize=0)
    children.append((p, error_file))
    return p

def read_event(p):
    deadline = time.monotonic() + 15
    sel = selectors.DefaultSelector()
    sel.register(p.stdout, selectors.EVENT_READ)
    try:
        while time.monotonic() < deadline:
            assert sel.select(max(0, deadline-time.monotonic())), "no observation before deadline"
            line = p.stdout.readline()
            assert line, "child exited before observation"
            if line.startswith(b"{"):
                return json.loads(line)
        raise AssertionError("event timeout")
    finally:
        sel.close()

def args(root, network=("01"+"00"*31, "02"+"00"*31, "03"+"00"*31)):
    return [binary, "-data-dir", str(root), "-listen", "127.0.0.1:0", "-network-id", network[0],
            "-chain-id-le", network[1], "-genesis-hash", network[2]]

def start(command):
    p = child(command)
    e = read_event(p)
    assert e["event"] == "infra_started" and not e["chainInitialized"] and p.poll() is None
    events.append(e)
    return p, e

def stop(p):
    p.terminate()
    assert p.wait(timeout=10) == 0

def refused(command, reason):
    r = subprocess.run(command, capture_output=True, timeout=15)
    assert r.returncode != 0 and not r.stdout, "unsafe initialization produced startup ACK"
    refusals.append({"reason": reason, "exitCode": r.returncode, "stderr": r.stderr.decode(errors="replace")})

def identity(root):
    p = root / "infra-identity-v1"
    return p.read_bytes() if p.exists() else None

try:
    cases = [("root_created", None), ("intent_opened", None), ("intent_written", 1),
             ("intent_synced", 1), ("kv_created", 1), ("boot_before_write", None),
             ("boot_synced", 1), ("completion_opened", None),
             ("completion_written", 2), ("completion_synced", 2), ("session_ready", 2)]
    for stage, sequence in cases:
        root = workspace / ("cut-"+stage)
        env = dict(os.environ, SUPERFAST_PUBLIC_TEST_INIT_ROOT=str(root), SUPERFAST_PUBLIC_TEST_INIT_CUT=stage)
        p = child([boot_test, "-test.run=^TestInitializationProcessHelper$", "-test.v"], env)
        observation = read_event(p)
        assert observation == {"event":"initialization_cut", "stage":stage}
        before = identity(root)
        p.kill()
        assert p.wait(timeout=10) == -signal.SIGKILL
        if sequence is None:
            refused(args(root), "uncertain/partial initialization at "+stage)
            assert identity(root) == before, "refusal rewrote identity"
            cuts.append({"stage":stage, "signal":"SIGKILL", "result":"refused", "intentSha256":hashlib.sha256(before).hexdigest() if before is not None else None})
            continue
        assert len(before) == 211 and before[:8] == b"SFINFRA1"
        assert hashlib.sha256(before[:179]).digest() == before[179:]
        p, event = start(args(root))
        storage = event["storage"]
        assert storage["storageId"] == before[106:138].hex() and storage["bootSequence"] == str(sequence)
        if sequence == 1:
            assert storage["recovery"] == "initialization_recovered" and storage["runId"] == before[138:170].hex()
        else:
            assert storage["recovery"] == "unclean_restart"
        assert (root / "infra-initialized-v1").read_bytes() == before
        stop(p)
        p, restarted = start(args(root))
        assert restarted["storage"]["storageId"] == storage["storageId"]
        assert restarted["storage"]["recovery"] == "clean_restart"
        assert restarted["storage"]["bootSequence"] == str(sequence+1)
        stop(p)
        cuts.append({"stage":stage, "signal":"SIGKILL", "result":"same_identity", "intentSha256":hashlib.sha256(before).hexdigest(), "firstSequence":sequence})

    # Existing development replayer runs only after a new root identity completes.
    scenario = json.loads(pathlib.Path(fixture_file).read_text(encoding="utf-8"))["scenarios"][0]
    config = workspace / "bootstrap.json"
    config.write_text(json.dumps(scenario["config"], separators=(",", ":")), encoding="utf-8")
    os.chmod(config, 0o600)
    root = workspace / "development-node"
    command = args(root, ("11"*32, "22"*32, "33"*32)) + ["-development-bootstrap", str(config)]
    p, first = start(command+["-initialize-development-recovery"])
    assert first["developmentRecovery"]["revision"] == "0"
    stop(p)
    expected = scenario["states"][1]
    journal = root / "development-account-journal-v1" / "accounts.log"
    with open(journal, "wb") as f:
        f.write(bytes.fromhex(expected["fileHex"]))
        f.flush()
        os.fsync(f.fileno())
    p, replayed = start(command)
    assert replayed["developmentRecovery"]["localStateId"] == expected["stateID"]
    assert replayed["developmentRecovery"]["revision"] == "2" and not replayed["developmentRecovery"]["fundsAuthorized"]
    stop(p)
    os.rename(root / "infra-kv-v1", root / "retained-original-kv")
    refused(command, "completed development root with missing KV")
    assert not (root / "infra-kv-v1").exists(), "lost initialized KV was recreated"

    root = workspace / "halt-node"
    p = child([boot_test, "-test.run=^TestHaltProcessHelper$", "-test.v"], dict(os.environ, SUPERFAST_PUBLIC_TEST_HALT_ROOT=str(root)))
    halt_ack = read_event(p)
    assert halt_ack["event"] == "halt_durable_ack"
    p.kill()
    assert p.wait(timeout=10) == -signal.SIGKILL
    refused(args(root), "HALT survives new initialization path and ACK->SIGKILL")
    os.rename(root / "infra-initialized-v1", root / "retained-completion")
    refused(args(root), "missing completion cannot bypass surviving HALT")
    print(json.dumps({"result":"passed", "cuts":cuts, "actualSIGKILLs":len(cases)+1,
                      "actualStartupAcks":len(events), "actualRefusals":len(refusals),
                      "events":events, "refusals":refusals, "haltAck":halt_ack,
                      "physicalPowerLossTested":False}, indent=2))
finally:
    for p, error_file in children:
        if p.poll() is None:
            p.kill()
            p.wait(timeout=10)
        error_file.close()
