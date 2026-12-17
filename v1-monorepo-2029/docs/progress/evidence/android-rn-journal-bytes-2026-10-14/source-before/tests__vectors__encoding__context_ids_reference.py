"""Offline independent SHA256/link facts, not certificate verification."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
VECTOR = ROOT / "tests/vectors/encoding/context-ids-v0.1.json"
CONTEXT = ROOT / "tests/vectors/encoding/context-v0.1.json"
REFERENCE = ROOT / "tests/vectors/encoding/context_reference.py"


def lf_digest(path):
    return hashlib.sha256(path.read_text(encoding="utf-8").replace("\r\n", "\n").encode()).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    output = pathlib.Path(args.output).resolve()
    allowed = ROOT / "docs/progress/evidence/f2-ids-2026-10-12"
    if output.parent != allowed.resolve() or not re.fullmatch(r"(?:final|wip)[a-z0-9-]*-python\.json", output.name):
        parser.error("output must be a fresh named Python report in this batch directory")
    if output.exists() or output.is_symlink():
        parser.error("preserve existing report")
    for path in [VECTOR, CONTEXT]:
        if not path.is_file() or path.stat().st_size > 1024 * 1024:
            raise ValueError("fixture type/budget")
    spec = importlib.util.spec_from_file_location("context_reference", REFERENCE)
    ref = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ref)
    doc = json.loads(VECTOR.read_bytes())
    old = json.loads(CONTEXT.read_bytes())
    if set(doc) != {"format", "version", "contextVectorsSHA256LF", "hashVectors", "commitLinks"}:
        raise ValueError("exact fixture fields")
    if doc["format"] != "superfast.f2.context-id-vectors.v1" or doc["version"] != "0.1.0":
        raise ValueError("fixture metadata")
    if doc["contextVectorsSHA256LF"] != lf_digest(CONTEXT):
        raise ValueError("fixed context fixture binding")
    if old["format"] != "superfast.f2.context-vectors.v1" or old["version"] != "0.1.0":
        raise ValueError("context fixture metadata")
    values = {v["id"]: v for v in old["vectors"]}
    if len(values) != 10 or len(old["vectors"]) != 10 or len(doc["hashVectors"]) != 10:
        raise ValueError("complete corpus")
    if {v["id"] for v in doc["hashVectors"]} != set(values):
        raise ValueError("exact ID corpus")
    rows = []
    for item in doc["hashVectors"]:
        if set(item) != {"id", "purpose", "sha256"}:
            raise ValueError("exact hash fields")
        value = values[item["id"]]
        encoded = ref.encode(value)
        actual = hashlib.sha256(encoded).hexdigest()
        passed = encoded.hex() == value["hex"] and item["purpose"] == value["purpose"] and actual == item["sha256"]
        rows.append({"id": item["id"], "kind": "proposition-id", "result": "passed" if passed else "failed", "sha256": actual})
    prepares = {k for k, v in values.items() if v["purpose"] == "prepare"}
    if len(doc["commitLinks"]) != 4 or {v["prepareRef"] for v in doc["commitLinks"]} != prepares:
        raise ValueError("exact commit link corpus")
    if len({v["id"] for v in doc["commitLinks"]}) != 4:
        raise ValueError("unique link IDs")
    for item in doc["commitLinks"]:
        if set(item) != {"id", "prepareRef", "prepareID", "commitHex", "commitID"}:
            raise ValueError("exact link fields")
        value = values[item["prepareRef"]]
        prepare_id = hashlib.sha256(ref.encode(value)).hexdigest()
        commit = {**value, "id": item["id"], "purpose": "commit", "prepareID": prepare_id}
        encoded = ref.encode(commit)
        actual = hashlib.sha256(encoded).hexdigest()
        decoded = ref.decode(bytes.fromhex(item["commitHex"]), "commit")
        fields = {k: v for k, v in commit.items() if k not in {"id", "hex"}}
        passed = prepare_id == item["prepareID"] and encoded.hex() == item["commitHex"] and actual == item["commitID"] and decoded == fields
        rows.append({"id": item["id"], "kind": "commit-link", "result": "passed" if passed else "failed", "prepareID": prepare_id, "commitID": actual})
    files = ["tests/vectors/encoding/context_ids_reference.py", "tests/vectors/encoding/context-ids-v0.1.json",
             "tests/vectors/encoding/context_reference.py", "tests/vectors/encoding/context-v0.1.json",
             "docs/protocol-freeze/consensus-identity-v1.md", "superfas-node/internal/protocol/contextid/id.go"]
    passed = all(r["result"] == "passed" for r in rows)
    report = {"result": "passed" if passed else "failed", "actualExitCode": 0 if passed else 1,
              "scope": "14 separate Python stdlib byte/hash/link facts only; same author, not independent review, signatures, quorum or full F2 approval.",
              "runtime": sys.version, "executable": sys.executable, "command": sys.argv,
              "fixtureSHA256": hashlib.sha256(VECTOR.read_bytes()).hexdigest(), "rows": rows,
              "sourceHashes": [{"path": p, "algorithm": "sha256-utf8-LF", "sha256": lf_digest(ROOT / p)} for p in files]}
    with output.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(report, stream, indent=2)
        stream.write("\n")
    print(json.dumps({"result": report["result"], "rows": len(rows)}))
    return report["actualExitCode"]


if __name__ == "__main__":
    sys.exit(main())
