"""Exercise the actual Linux CLI and HTTP sockets; only public local IDs."""
import http.client
import json
import os
import pathlib
import selectors
import signal
import subprocess
import sys

binary, workspace = sys.argv[1:]
root = pathlib.Path(workspace) / "process-node"
args = [binary, "-data-dir", str(root), "-listen", "127.0.0.1:0",
        "-network-id", "11" * 32, "-chain-id-le", "01" + "00" * 31,
        "-genesis-hash", "33" * 32]
children = []
artifacts = []

def start(extra=None):
    errfile = open(pathlib.Path(workspace) / ("process-%d.stderr" % len(children)), "wb")
    p = subprocess.Popen(extra or args, stdout=subprocess.PIPE, stderr=errfile)
    children.append((p, errfile))
    selector = selectors.DefaultSelector()
    selector.register(p.stdout, selectors.EVENT_READ)
    assert selector.select(10), "no startup event"
    event = json.loads(p.stdout.readline())
    selector.close()
    assert event["event"] == "infra_started" and event["chainInitialized"] is False
    assert p.poll() is None
    artifacts.append(event)
    return p, event

def stop(p, sig):
    p.send_signal(sig)
    result = p.wait(timeout=10)
    assert result == (0 if sig == signal.SIGTERM else -signal.SIGKILL), result

try:
    first, event1 = start()
    address = event1["endpoint"].split("http://", 1)[1]
    conn = http.client.HTTPConnection(address, timeout=3)
    conn.request("GET", "/v1/runtime")
    response = conn.getresponse()
    runtime = json.loads(response.read())
    assert response.status == 200 and runtime["chain"] is None
    assert runtime["instanceId"] == event1["instanceId"]
    assert not any(runtime["capabilities"].values())
    conn.request("GET", "/health/ready")
    response = conn.getresponse()
    assert response.status == 503
    response.read()
    conn.close()
    assert event1["storage"]["bootSequence"] == "1"
    # A second process cannot become owner or produce a startup ACK.
    denied = subprocess.run(args, capture_output=True, timeout=10)
    assert denied.returncode != 0 and not denied.stdout
    stop(first, signal.SIGTERM)
    second, event2 = start()
    assert event2["storage"]["bootSequence"] == "2"
    assert event2["storage"]["recovery"] == "clean_restart"
    # Kill after the actual durable startup ACK, without invoking Close.
    stop(second, signal.SIGKILL)
    third, event3 = start()
    assert event3["storage"]["bootSequence"] == "3"
    assert event3["storage"]["recovery"] == "unclean_restart"
    stop(third, signal.SIGTERM)
    wrong = args.copy()
    wrong[wrong.index("-genesis-hash") + 1] = "66" * 32
    denied = subprocess.run(wrong, capture_output=True, timeout=10)
    assert denied.returncode != 0 and not denied.stdout
    assert b"another configured network" in denied.stderr
    fourth, event4 = start()
    assert event4["storage"]["bootSequence"] == "4"
    assert event4["storage"]["recovery"] == "clean_restart"
    stop(fourth, signal.SIGTERM)
    assert len({e["storage"]["storageId"] for e in artifacts}) == 1
    assert len({e["storage"]["runId"] for e in artifacts}) == 4
    assert len({e["instanceId"] for e in artifacts}) == 4
    print(json.dumps({"result": "passed", "events": artifacts,
                      "coverage": ["real HTTP process identity and null chain", "ready=503",
                                   "exclusive owner rejection", "SIGTERM drained clean restart",
                                   "startup ACK then SIGKILL and unclean restart",
                                   "wrong network refused without increment", "stable storage identity"]}, indent=2))
finally:
    for p, errfile in children:
        if p.poll() is None:
            p.kill()
            p.wait(timeout=10)
        errfile.close()
