"""Independent stdlib facts for an offline context-preimage draft, not crypto."""
import argparse
import hashlib
import json
import pathlib
import re
import struct
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
VECTOR = ROOT / "tests/vectors/encoding/context-v0.1.json"
MAGIC = b"SFCPRE01"
PURPOSE = {"prepare": 1, "commit": 2, "exit": 3}
SIZES = {"prepare": 251, "commit": 283, "exit": 219}
CONTEXT_KEYS = {"networkID", "chainIDLE", "genesisHash", "height", "rulesDigest", "setDigest", "parentHash"}


def number(value):
    if not isinstance(value, str) or not re.fullmatch(r"0|[1-9][0-9]{0,19}", value):
        raise ValueError("canonical uint64 fixture required")
    result = int(value)
    if result >= 1 << 64:
        raise ValueError("uint64 fixture overflow")
    return result


def identifier(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{64}", value):
        raise ValueError("exact lowercase 32-byte fixture required")
    return bytes.fromhex(value)


def encode(value):
    purpose = value["purpose"]
    if purpose not in PURPOSE or type(value["version"]) is not int or value["version"] != 1:
        raise ValueError("purpose/version")
    extras = {"targetView"} if purpose == "exit" else {"view", "blockHash"}
    if purpose == "commit":
        extras.add("prepareID")
    if set(value) != {"id", "purpose", "version", "context", "hex"} | extras:
        raise ValueError("exact fixture fields")
    c = value["context"]
    if not isinstance(c, dict) or set(c) != CONTEXT_KEYS:
        raise ValueError("exact context fields")
    out = MAGIC + struct.pack("<HB", 1, PURPOSE[purpose])
    out += identifier(c["networkID"]) + identifier(c["chainIDLE"]) + identifier(c["genesisHash"])
    out += struct.pack("<Q", number(c["height"]))
    out += identifier(c["rulesDigest"]) + identifier(c["setDigest"]) + identifier(c["parentHash"])
    out += struct.pack("<Q", number(value["targetView"] if purpose == "exit" else value["view"]))
    if purpose != "exit":
        out += identifier(value["blockHash"])
    if purpose == "commit":
        out += identifier(value["prepareID"])
    if len(out) != SIZES[purpose]:
        raise ValueError("layout size")
    return out


def decode(data, purpose):
    if len(data) != SIZES[purpose] or data[:8] != MAGIC:
        raise ValueError("domain/length")
    version, tag = struct.unpack("<HB", data[8:11])
    if version != 1 or tag != PURPOSE[purpose]:
        raise ValueError("version/purpose")
    c = {"networkID": data[11:43].hex(), "chainIDLE": data[43:75].hex(), "genesisHash": data[75:107].hex(),
         "height": str(struct.unpack("<Q", data[107:115])[0]), "rulesDigest": data[115:147].hex(),
         "setDigest": data[147:179].hex(), "parentHash": data[179:211].hex()}
    result = {"purpose": purpose, "version": 1, "context": c}
    result["targetView" if purpose == "exit" else "view"] = str(struct.unpack("<Q", data[211:219])[0])
    if purpose != "exit":
        result["blockHash"] = data[219:251].hex()
    if purpose == "commit":
        result["prepareID"] = data[251:283].hex()
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    output = pathlib.Path(args.output).resolve()
    allowed = ROOT / "docs/progress/evidence/f2-layout-2026-10-12"
    if output.parent != allowed.resolve() or not re.fullmatch(r"(?:final|wip)[a-z0-9-]*-python\.json", output.name):
        parser.error("output must be a fresh named Python report in this batch directory")
    if output.exists() or output.is_symlink():
        parser.error("preserve existing report")
    if not VECTOR.is_file() or VECTOR.stat().st_size > 1024 * 1024:
        raise ValueError("fixture budget/type")
    raw = VECTOR.read_bytes()
    doc = json.loads(raw)
    if set(doc) != {"format", "version", "vectors"} or doc["format"] != "superfast.f2.context-vectors.v1" or doc["version"] != "0.1.0":
        raise ValueError("fixture metadata")
    if len(doc["vectors"]) != 10 or len({v["id"] for v in doc["vectors"]}) != 10:
        raise ValueError("complete unique corpus")
    rows = []
    for value in doc["vectors"]:
        encoded = encode(value)
        expected = bytes.fromhex(value["hex"])
        actual = decode(expected, value["purpose"])
        fields = {k: v for k, v in value.items() if k not in {"id", "hex"}}
        rows.append({"id": value["id"], "result": "passed" if encoded == expected and actual == fields else "failed", "hex": encoded.hex()})
    sources = ["tests/vectors/encoding/context_reference.py", "tests/vectors/encoding/context-v0.1.json",
               "docs/protocol-freeze/encoding-layouts-v1.md", "superfas-node/internal/protocol/contextwire/context.go"]
    report = {"result": "passed" if all(r["result"] == "passed" for r in rows) else "failed", "actualExitCode": 0 if all(r["result"] == "passed" for r in rows) else 1,
              "scope": "Independent stdlib preimage byte facts only; no hashes, signatures, native send/receive or professional approval.",
              "runtime": sys.version, "executable": sys.executable, "command": sys.argv,
              "fixtureSHA256": hashlib.sha256(raw).hexdigest(), "rows": rows,
              "sourceHashes": [{"path": p, "sha256": hashlib.sha256((ROOT / p).read_text(encoding="utf-8").replace("\r\n", "\n").encode()).hexdigest(), "algorithm": "sha256-utf8-LF"} for p in sources]}
    with output.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print(json.dumps({"result": report["result"], "rows": len(rows)}))
    return report["actualExitCode"]


if __name__ == "__main__":
    sys.exit(main())
