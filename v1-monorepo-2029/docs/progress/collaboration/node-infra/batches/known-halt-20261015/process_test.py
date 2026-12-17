"""Real Linux CLI and Pebble HALT-ACK -> SIGKILL observations; public data only."""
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
scenario = json.loads(pathlib.Path(fixture_file).read_text(encoding="utf-8"))["scenarios"][0]
root = workspace / "history-node"
log_dir = root / "development-account-journal-v1"
log_dir.mkdir(parents=True, mode=0o700)
os.chmod(root, 0o700)
log_path = log_dir / "accounts.log"
config = workspace / "bootstrap.json"
config.write_text(json.dumps(scenario["config"], separators=(",", ":")), encoding="utf-8")
os.chmod(config, 0o600)
args = [binary, "-data-dir", str(root), "-listen", "127.0.0.1:0", "-network-id", "11"*32,
        "-chain-id-le", "22"*32, "-genesis-hash", "33"*32,
        "-development-bootstrap", str(config)]
children, events, refusals, helper_lines = [], [], [], []

def put_log(state):
    with open(log_path, "wb") as f:
        os.chmod(log_path, 0o600)
        f.write(bytes.fromhex(state["fileHex"]))
        f.flush()
        os.fsync(f.fileno())

def child(command, env=None):
    error_file = open(workspace / ("halt-child-%d.stderr" % len(children)), "wb")
    p = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=error_file, env=env)
    children.append((p, error_file))
    return p

def read_event(p, helper=False):
    deadline = time.monotonic() + 15
    sel = selectors.DefaultSelector()
    sel.register(p.stdout, selectors.EVENT_READ)
    try:
        while time.monotonic() < deadline:
            assert sel.select(max(0, deadline-time.monotonic())), "no startup observation"
            line = p.stdout.readline()
            assert line, "child exited before observation"
            if helper:
                helper_lines.append(line.decode(errors="replace"))
            if line.startswith(b"{"):
                return json.loads(line)
        raise AssertionError("event timeout")
    finally:
        sel.close()

def refused(command, reason):
    r = subprocess.run(command, capture_output=True, timeout=15)
    error = r.stderr.decode(errors="replace")
    assert r.returncode != 0 and not r.stdout, "HALTED directory produced startup ACK"
    assert "halted recovery history; no automatic reset" in error, error
    refusals.append({"reason": reason, "exitCode": r.returncode, "stderr": error})

try:
    expected = scenario["states"][1]
    put_log(expected)
    p = child(args + ["-initialize-development-recovery"])
    first = read_event(p)
    events.append(first)
    assert first["developmentRecovery"]["localStateId"] == expected["stateID"]
    p.kill()
    assert p.wait(timeout=10) == -signal.SIGKILL
    p = child(args)
    second = read_event(p)
    events.append(second)
    assert second["storage"]["recovery"] == "unclean_restart"
    assert second["storage"]["storageId"] == first["storage"]["storageId"]
    assert second["developmentRecovery"]["localStateId"] == expected["stateID"]
    assert not second["chainInitialized"] and not second["developmentRecovery"]["fundsAuthorized"]
    p.terminate()
    assert p.wait(timeout=10) == 0
    put_log(scenario["states"][0])
    refused(args, "actual remembered journal regression detects and syncs HALT")
    put_log(expected)
    refused(args, "restored complete valid journal cannot clear known HALT")
    refused(args[:-2], "omitting recovery cannot bypass known HALT")
    refused(args, "repeated open cannot clear HALT")

    cut_root = workspace / "halt-ack-cut"
    env = dict(os.environ, SUPERFAST_PUBLIC_TEST_HALT_ROOT=str(cut_root))
    p = child([boot_test, "-test.run=^TestHaltProcessHelper$", "-test.v"], env)
    halt_ack = read_event(p, helper=True)
    assert halt_ack["event"] == "halt_durable_ack" and p.poll() is None
    p.kill()
    assert p.wait(timeout=10) == -signal.SIGKILL
    helper_args = [binary, "-data-dir", str(cut_root), "-listen", "127.0.0.1:0",
                   "-network-id", "01"+"00"*31, "-chain-id-le", "02"+"00"*31,
                   "-genesis-hash", "03"+"00"*31]
    refused(helper_args, "real Pebble HALT acknowledgement then SIGKILL remains halted")
    print(json.dumps({"result": "passed", "events": events, "actualStartupAcks": len(events),
                      "refusals": refusals, "actualRefusals": len(refusals),
                      "haltAckCut": {"event": halt_ack, "signal": "SIGKILL", "stdout": helper_lines},
                      "physicalPowerLossTested": False}, indent=2))
finally:
    for p, error_file in children:
        if p.poll() is None:
            p.kill()
            p.wait(timeout=10)
        error_file.close()
