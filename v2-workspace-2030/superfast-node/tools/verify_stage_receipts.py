"""Independently verify native receipt contents/proofs on an isolated stage.

Reads only public manifests/reports. No signing keys, process control or remote
endpoints are accepted. Run after stage_faults.ps1 to verify persisted history.
"""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import struct
import urllib.parse
import urllib.request
from datetime import datetime, timezone

ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def b58encode(data):
    number = int.from_bytes(data, "big")
    result = ""
    while number:
        number, remainder = divmod(number, 58)
        result = ALPHABET[remainder] + result
    return "1" * (len(data) - len(data.lstrip(b"\0"))) + result


def hash_bytes(value):
    number = 0
    for char in value:
        number = number * 58 + ALPHABET.index(char)
    data = number.to_bytes((number.bit_length() + 7) // 8, "big")
    data = b"\0" * (len(value) - len(value.lstrip("1"))) + data
    if len(data) != 32:
        raise ValueError("invalid hash length")
    return data


def digest(data):
    return hashlib.sha256(data).digest()


def check_proof(leaf_hash, index, count, siblings, root):
    if not 1 <= count <= 131072 or not 0 <= index < count or len(siblings) > 18:
        raise ValueError("invalid proof bounds")
    current = digest(b"superfast.receipt.leaf.v1\0" + leaf_hash)
    width = count
    at = 0
    while width > 1:
        sibling = hash_bytes(siblings[at])
        if index ^ 1 >= width and sibling != current:
            raise ValueError("invalid odd sibling")
        a, b = (current, sibling) if index % 2 == 0 else (sibling, current)
        current = digest(b"superfast.receipt.node.v1\0" + a + b)
        index //= 2
        width = (width + 1) // 2
        at += 1
    if at != len(siblings) or digest(b"superfast.receipt.root.v1\0" + struct.pack("<Q", count) + current) != hash_bytes(root):
        raise ValueError("receipt proof root mismatch")


def no_duplicates(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON field")
        result[key] = value
    return result


def project_event(event):
    return {"program": b58encode(bytes(event["program"])), "realm": b58encode(bytes(event["realm"])),
            "address": "0x" + bytes(event["address"]).hex(),
            "topics": ["0x" + bytes(topic).hex() for topic in event.get("topics", [])],
            "data": "0x" + base64.b64decode(event.get("data", ""), validate=True).hex()}


class RPC:
    def __init__(self):
        self.next_id = 0
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect)

    def call(self, endpoint, method, params):
        parsed = urllib.parse.urlsplit(endpoint)
        if parsed.scheme != "http" or parsed.hostname != "127.0.0.1" or not parsed.port or parsed.username or parsed.query or parsed.fragment:
            raise ValueError("stage endpoint must be an explicit loopback port")
        self.next_id += 1
        data = json.dumps({"jsonrpc": "2.0", "id": self.next_id, "method": method, "params": params}).encode()
        req = urllib.request.Request(endpoint, data=data, headers={"Content-Type": "application/json"})
        with self.opener.open(req, timeout=4) as response:
            data = response.read((16 << 20) + 1)
            if len(data) > 16 << 20:
                raise ValueError("oversized response")
            if not response.headers.get("X-Request-ID"):
                raise ValueError("server request trace missing")
        reply = json.loads(data, object_pairs_hook=no_duplicates)
        if reply.get("jsonrpc") != "2.0" or reply.get("id") != self.next_id or "error" in reply or "result" not in reply:
            raise ValueError("invalid RPC envelope")
        return reply["result"]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def verify(root):
    repo = Path(__file__).resolve().parents[1]
    root = root.resolve()
    if root.parent != (repo / "tmp").resolve() or not root.name.startswith("superfast-stage-"):
        raise ValueError("only this project's tmp/superfast-stage-* is accepted")
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8-sig"))
    contracts = json.loads((root / "contracts-report.json").read_text(encoding="utf-8-sig"))
    faults = json.loads((root / "faults-report.json").read_text(encoding="utf-8-sig"))
    chain = manifest["chain_id"]
    if not chain.startswith("superfast-stage-") or len(manifest["nodes"]) != 4 or not contracts["complete"] or not faults["complete"]:
        raise ValueError("completed four-node business and restart checks required")
    rpc = RPC()
    for node in manifest["nodes"]:
        status = rpc.call(node["rpc"], "getNodeStatus", [])
        if status["chain_id"] != chain or status["peer_id"] != node["peer_id"]:
            raise ValueError("stage node identity mismatch")
    report = {"chain_id": chain, "checked_at": datetime.now(timezone.utc).isoformat(),
              "after_fault_restart": True, "complete": False, "receipts": [], "events": 0}
    for transaction in contracts["transactions"]:
        signature = transaction["signature"]
        expected_hash = transaction["execution_receipt_hash"]
        event_count = transaction["event_count"]
        for node in manifest["nodes"]:
            detail = rpc.call(node["rpc"], "getTransaction", [signature])
            if not detail["found"] or not detail["finalized"] or detail["blockhash"] != transaction["blockhash"] or detail.get("error"):
                raise ValueError("finalized transaction changed after restart")
            receipt = detail["execution_receipt"]
            if receipt.get("events_redacted") or len(receipt["canonical_base64"]) > 3 << 20:
                raise ValueError("transparent receipt unavailable or oversized")
            raw = base64.b64decode(receipt["canonical_base64"], validate=True)
            value = json.loads(raw, object_pairs_hook=no_duplicates)
            receipt_hash = digest(b"superfast.execution.receipt.v2\0" + raw)
            if b58encode(receipt_hash) != expected_hash or receipt["hash"] != expected_hash:
                raise ValueError("persisted receipt contents changed")
            if value["version"] != 2 or value["transaction_id"] != signature or value["chain_id"] != chain or value["status"] != 1:
                raise ValueError("invalid receipt identity/status")
            block = rpc.call(node["rpc"], "getBlock", [detail["slot"]])
            if block["receipt_root"] != transaction["receipt_root"] or block["blockhash"] != transaction["blockhash"] or receipt["block_receipt_root"] != block["receipt_root"]:
                raise ValueError("canonical block/root changed")
            check_proof(receipt_hash, receipt["receipt_index"], receipt["receipt_count"], receipt["receipt_proof"], block["receipt_root"])
            events = [project_event(event) for event in value.get("evm_events", [])]
            if events != receipt.get("evm_events", []) or len(events) != event_count or any(e["program"] != contracts["program"] or e["realm"] != contracts["realm"] for e in events):
                raise ValueError("event projection or domain differs")
            if str(value["fee_lamports"]) != receipt["fee_lamports"] or value.get("log_messages", []) != receipt.get("log_messages", []) or value["compute_units"] != receipt["compute_units"]:
                raise ValueError("execution metadata differs")
        report["receipts"].append({"signature": signature, "hash": expected_hash, "event_count": event_count, "all_four_verified": True})
        report["events"] += event_count
    if report["events"] == 0:
        raise ValueError("no real EVM events were exercised")
    report["complete"] = True
    (root / "receipts-after-restart.json").write_bytes((json.dumps(report, ensure_ascii=False, indent=2) + "\n").encode())
    logging_report = {"complete": True, "nodes": []}
    for node in manifest["nodes"]:
        directory = root / "logs" / ("node%d" % node["index"])
        levels, traced, records = {}, 0, 0
        files = sorted(directory.glob("node.log*"))
        if not files or len(files) > 4:
            raise ValueError("unexpected log files/count")
        for path in files:
            if path.stat().st_size > 10 << 20:
                raise ValueError("log file size budget exceeded")
            with path.open(encoding="utf-8") as stream:
                for line in stream:
                    value = json.loads(line, object_pairs_hook=no_duplicates)
                    if "%!w(" in line:
                        raise ValueError("invalid wrapped-error formatting in a structured log")
                    records += 1
                    level = value["level"]
                    if level not in ("DEBUG", "INFO", "WARN", "ERROR") or level == "DEBUG":
                        raise ValueError("invalid severity or debug record below configured INFO")
                    levels[level] = levels.get(level, 0) + 1
                    if value["msg"] == "logging configured":
                        if value["configured_level"] != "info" or value["max_size_bytes"] != 10 << 20 or value["retention_days"] != 7 or value["max_backups"] != 3:
                            raise ValueError("effective logging configuration differs")
                    elif value.get("context", {}).get("node") != "superfast-stage-%d" % node["index"]:
                        raise ValueError("node context missing")
                    if value.get("event") == "rpc.http.completed":
                        if not value.get("request_id") or "status" not in value or "duration_ms" not in value:
                            raise ValueError("incomplete HTTP trace")
                        traced += 1
        if traced == 0:
            raise ValueError("no real RPC traces")
        logging_report["nodes"].append({"index": node["index"], "directory": str(directory), "files": len(files), "records": records, "levels": levels, "http_traces": traced, "valid_unique_json_fields": True, "max_file_bytes": max(p.stat().st_size for p in files)})
    (root / "logging-report.json").write_bytes((json.dumps(logging_report, ensure_ascii=False, indent=2) + "\n").encode())
    print("Verified %d persisted receipts and %d EVM events on all four nodes after restart." % (len(report["receipts"]), report["events"]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    verify(parser.parse_args().root)
