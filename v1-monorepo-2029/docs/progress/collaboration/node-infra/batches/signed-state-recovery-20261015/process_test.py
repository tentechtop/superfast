"""Actual CLI recovery from old independent PUBLIC_TEST signed journal bytes."""
import http.client
import json
import os
import pathlib
import selectors
import signal
import subprocess
import sys

binary, workspace, fixture_file = sys.argv[1:]
workspace = pathlib.Path(workspace)
fixture = json.loads(pathlib.Path(fixture_file).read_text(encoding="utf-8"))
scenario = fixture["scenarios"][0]
root = workspace / "state-node"
log_dir = root / "development-account-journal-v1"
log_dir.mkdir(parents=True, mode=0o700)
os.chmod(root, 0o700)
os.chmod(log_dir, 0o700)
log_path = log_dir / "accounts.log"
config_path = workspace / "bootstrap.json"
config_path.write_text(json.dumps(scenario["config"], separators=(",", ":")), encoding="utf-8")
os.chmod(config_path, 0o600)
args = [binary, "-data-dir", str(root), "-listen", "127.0.0.1:0", "-network-id", "11"*32,
        "-chain-id-le", "22"*32, "-genesis-hash", "33"*32,
        "-development-bootstrap", str(config_path)]
children = []
events = []
refusals = []

def write_log(raw):
    with open(log_path, "wb") as f:
        os.chmod(log_path, 0o600)
        f.write(bytes.fromhex(raw))
        f.flush()
        os.fsync(f.fileno())

def start(enroll=False):
    stderr = open(workspace / ("state-process-%d.stderr" % len(children)), "wb")
    p = subprocess.Popen(args + (["-initialize-development-recovery"] if enroll else []),
                         stdout=subprocess.PIPE, stderr=stderr)
    children.append((p, stderr))
    sel = selectors.DefaultSelector()
    sel.register(p.stdout, selectors.EVENT_READ)
    assert sel.select(10), "startup timed out"
    line = p.stdout.readline()
    assert line, "startup refused; inspect process stderr"
    event = json.loads(line)
    sel.close()
    events.append(event)
    assert p.poll() is None and event["chainInitialized"] is False
    state = event["developmentRecovery"]
    assert state["trust"] == "unverified_development_state" and state["localDurable"] is True
    assert state["finalized"] is False and state["productionAccepted"] is False and state["fundsAuthorized"] is False
    return p, event

def stop(p, sig):
    p.send_signal(sig)
    assert p.wait(timeout=10) == (0 if sig == signal.SIGTERM else -signal.SIGKILL)

def refused(command, reason):
    r = subprocess.run(command, capture_output=True, timeout=10)
    assert r.returncode != 0 and not r.stdout, "bad recovery produced startup ACK"
    refusals.append({"reason": reason, "exitCode": r.returncode, "stderr": r.stderr.decode(errors="replace")})

try:
    write_log(scenario["states"][0]["fileHex"])
    p, first = start(True)
    assert first["developmentRecovery"]["revision"] == "1"
    stop(p, signal.SIGTERM)
    write_log(scenario["states"][1]["fileHex"])
    p, second = start()
    expected = scenario["states"][1]
    assert second["developmentRecovery"]["revision"] == "2"
    assert second["developmentRecovery"]["localStateId"] == expected["stateID"]
    assert second["developmentRecovery"]["recovery"] == "replayed_extended_prefix"
    stop(p, signal.SIGKILL)  # actual post-replay, post-checkpoint startup ACK
    p, third = start()
    assert third["storage"]["recovery"] == "unclean_restart"
    assert third["developmentRecovery"]["localStateId"] == expected["stateID"]
    connection = http.client.HTTPConnection(third["endpoint"].split("http://", 1)[1], timeout=3)
    connection.request("GET", "/health/ready")
    response = connection.getresponse()
    assert response.status == 503
    response.read()
    connection.close()
    stop(p, signal.SIGTERM)
    write_log(scenario["states"][0]["fileHex"])
    refused(args, "journal rolled back below remembered prefix")
    write_log(fixture["fork"]["extendedFile"])
    refused(args, "valid signed fork rewrites remembered prefix")
    log_path.unlink()
    refused(args, "remembered journal missing")
    assert not log_path.exists(), "missing log was recreated"
    write_log(expected["fileHex"])
    p, fourth = start()
    assert fourth["developmentRecovery"]["fileHash"] == expected["fileHash"]
    assert fourth["developmentRecovery"]["localStateId"] == expected["stateID"]
    stop(p, signal.SIGTERM)
    refused(args[:-2], "omitting configured recovery is refused")
    assert len({e["storage"]["storageId"] for e in events}) == 1
    print(json.dumps({"result": "passed", "events": events, "refusals": refusals,
                      "actualStartupAcks": len(events), "actualRefusals": len(refusals)}, indent=2))
finally:
    for p, stderr in children:
        if p.poll() is None:
            p.kill()
            p.wait(timeout=10)
        stderr.close()
