"""Verify public stage receipts after measurement; no restart is claimed."""
import base64
from datetime import datetime, timezone
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parents[1]
assert ROOT.parent == REPO / "tmp" and ROOT.name.startswith("superfast-stage-")
spec = importlib.util.spec_from_file_location("stage_receipts", REPO / "tools" / "verify_stage_receipts.py")
helpers = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helpers)


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8-sig"), object_pairs_hook=helpers.no_duplicates)


manifest = read("manifest.json")
contracts = read("contracts-report.json")
chain = manifest["chain_id"]
assert chain.startswith("superfast-stage-") and len(manifest["nodes"]) == 4 and contracts["complete"]
rpc = helpers.RPC()
for node in manifest["nodes"]:
    status = rpc.call(node["rpc"], "getNodeStatus", [])
    assert status["chain_id"] == chain and status["peer_id"] == node["peer_id"]

report = {"chain_id": chain, "checked_at": datetime.now(timezone.utc).isoformat(),
          "after_fault_restart": False, "complete": False, "receipts": [], "events": 0,
          "measurement": "Independent Python hash, Merkle proof and event projection checks on four live nodes after performance sampling; no fault or restart testing."}
for tx in contracts["transactions"]:
    signature, expected_hash = tx["signature"], tx["execution_receipt_hash"]
    for node in manifest["nodes"]:
        detail = rpc.call(node["rpc"], "getTransaction", [signature])
        assert detail["found"] and detail["finalized"] and not detail.get("error")
        assert detail["blockhash"] == tx["blockhash"]
        receipt = detail["execution_receipt"]
        assert len(receipt["canonical_base64"]) <= 3 << 20
        raw = base64.b64decode(receipt["canonical_base64"], validate=True)
        value = json.loads(raw, object_pairs_hook=helpers.no_duplicates)
        receipt_hash = helpers.digest(b"superfast.execution.receipt.v2\0" + raw)
        assert helpers.b58encode(receipt_hash) == expected_hash == receipt["hash"]
        assert value["version"] == 2 and value["transaction_id"] == signature
        assert value["chain_id"] == chain and value["status"] == 1
        block = rpc.call(node["rpc"], "getBlock", [detail["slot"]])
        assert block["receipt_root"] == tx["receipt_root"] == receipt["block_receipt_root"]
        assert block["blockhash"] == tx["blockhash"]
        helpers.check_proof(receipt_hash, receipt["receipt_index"], receipt["receipt_count"], receipt["receipt_proof"], block["receipt_root"])
        events = [helpers.project_event(e) for e in value.get("evm_events", [])]
        assert events == receipt.get("evm_events", []) and len(events) == tx["event_count"]
        assert all(e["program"] == contracts["program"] and e["realm"] == contracts["realm"] for e in events)
        assert str(value["fee_lamports"]) == receipt["fee_lamports"]
        assert value.get("log_messages", []) == receipt.get("log_messages", [])
        assert value["compute_units"] == receipt["compute_units"]
    report["receipts"].append({"signature": signature, "hash": expected_hash,
                               "event_count": tx["event_count"], "all_four_verified": True})
    report["events"] += tx["event_count"]
assert report["events"] > 0 and len(report["receipts"]) == 34
report["complete"] = True
with (ROOT / "receipts-current.json").open("w", encoding="utf-8", newline="\n") as stream:
    json.dump(report, stream, indent=2, ensure_ascii=False)
    stream.write("\n")
print("Verified %d receipts and %d distinct EVM events on all four nodes; no restart claimed." % (len(report["receipts"]), report["events"]))
