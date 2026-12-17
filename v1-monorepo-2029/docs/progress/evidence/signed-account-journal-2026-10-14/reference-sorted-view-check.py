"""Check only the corrected reversed-input StateView; no reference main runs."""
import argparse
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

parser = argparse.ArgumentParser()
parser.add_argument("--output", required=True, type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[4]
source = root / "tests/vectors/transactions/signed_journal_reference.py"
corpus = root / "tests/vectors/transactions/signed-journal-v0.1.json"
started = datetime.now(timezone.utc).isoformat()
spec = importlib.util.spec_from_file_location("signed_journal_sort_only", source)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
facts = json.loads(corpus.read_text(encoding="utf-8"))
row = next(row for row in facts["bootstrapCases"] if row["id"] == "same-state-different-order")
before = deepcopy(row["initial"])
actual = module.state_view(row["initial"], bytes.fromhex(row["baseBootstrapIDHex"]),
                          bytes.fromhex(row["journalIDHex"]), row["namespaceHex"])
assert actual == row["initialState"]
assert row["initial"] == before
assert actual["accounts"] is not row["initial"]["accounts"]
assert before["accounts"] != actual["accounts"]

def bind(path):
    data = path.read_bytes()
    return {"path": str(path), "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}

report = {"format": "superfast.f3.signed-journal-sorted-view-check.v1", "status": "passed",
          "startedAtUtc": started, "completedAtUtc": datetime.now(timezone.utc).isoformat(),
          "checks": 1, "caseID": row["id"], "completeViewEqual": True,
          "inputUnchanged": True, "accountSliceDetached": True,
          "bindings": [bind(Path(__file__)), bind(source), bind(corpus), bind(Path(sys.executable))],
          "scope": {"referenceMainExecuted": False, "wholeFramingModelReplayed": False,
                    "newGoExecuted": False, "signatureProofAlgorithmsExecuted": False}}
with args.output.open("x", encoding="utf-8", newline="\n") as target:
    target.write(json.dumps(report, indent=2) + "\n")
print(json.dumps({"status": "passed", "checks": 1, "caseID": row["id"]}))
