"""Offline independent BLS12-381 point facts; no pairing, PoP or signatures."""
import argparse
import hashlib
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[4]
P = int("1a0111ea397fe69a4b1ba7b6434bacd764774b84f38512bf6730d2a0f6b0f6241eabfffeb153ffffb9feffffffffaaab", 16)
R = int("73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000001", 16)
ZERO = (0, 0)


def add(a, b):
    return ((a[0] + b[0]) % P, (a[1] + b[1]) % P)


def neg(a):
    return (-a[0] % P, -a[1] % P)


def mul(a, b):
    return ((a[0] * b[0] - a[1] * b[1]) % P, (a[0] * b[1] + a[1] * b[0]) % P)


def inverse(a):
    divisor = pow((a[0] * a[0] + a[1] * a[1]) % P, -1, P)
    return (a[0] * divisor % P, -a[1] * divisor % P)


def sqrt_base(a):
    root = pow(a, (P + 1) // 4, P)
    return root if root * root % P == a % P else None


def sqrt_field(a, group):
    if group == "G1":
        root = sqrt_base(a[0])
        return None if root is None else (root, 0)
    if a[1] == 0:
        root = sqrt_base(a[0])
        if root is not None:
            return (root, 0)
        root = sqrt_base(-a[0] % P)
        return None if root is None else (0, root)
    norm = sqrt_base((a[0] * a[0] + a[1] * a[1]) % P)
    if norm is None:
        return None
    for choice in [norm, -norm % P]:
        x = sqrt_base((a[0] + choice) * pow(2, -1, P) % P)
        if x:
            result = (x, a[1] * pow(2 * x, -1, P) % P)
            if mul(result, result) == a:
                return result
    return None


def point_add(a, b):
    if a is None:
        return b
    if b is None:
        return a
    x1, y1 = a
    x2, y2 = b
    if x1 == x2:
        if add(y1, y2) == ZERO:
            return None
        slope = mul(mul((3, 0), mul(x1, x1)), inverse(mul((2, 0), y1)))
    else:
        slope = mul(add(y2, neg(y1)), inverse(add(x2, neg(x1))))
    x3 = add(add(mul(slope, slope), neg(x1)), neg(x2))
    y3 = add(mul(slope, add(x1, neg(x3))), neg(y1))
    return (x3, y3)


def scale(point, scalar):
    result = None
    while scalar:
        if scalar & 1:
            result = point_add(result, point)
        point = point_add(point, point)
        scalar >>= 1
    return result


def largest(y, group):
    value = y[1] if group == "G2" and y[1] else y[0]
    return value > P - value


def encode(point, group):
    x, y = point
    raw = bytearray(x[0].to_bytes(48, "big") if group == "G1" else x[1].to_bytes(48, "big") + x[0].to_bytes(48, "big"))
    raw[0] |= 0x80 | (0x20 if largest(y, group) else 0)
    return bytes(raw)


def parse(data, group):
    size = 48 if group == "G1" else 96
    if len(data) != size:
        return "LENGTH", None
    if not data[0] & 0x80:
        return "FLAGS", None
    if data[0] & 0x40:
        return "INFINITY", None
    coordinate = bytearray(data)
    coordinate[0] &= 0x1f
    a1 = int.from_bytes(coordinate[:48], "big")
    a0 = 0 if group == "G1" else int.from_bytes(coordinate[48:], "big")
    x = (a1, 0) if group == "G1" else (a0, a1)
    if x[0] >= P or x[1] >= P:
        return "POINT", None
    coefficient = (4, 0) if group == "G1" else (4, 4)
    y = sqrt_field(add(mul(mul(x, x), x), coefficient), group)
    if y is None:
        return "POINT", None
    if largest(y, group) != bool(data[0] & 0x20):
        y = neg(y)
    point = (x, y)
    if scale(point, R) is not None:
        return "POINT", None
    if encode(point, group) != data:
        return "CANONICAL", None
    return "accepted", point


def lf_digest(path):
    return hashlib.sha256(path.read_text(encoding="utf-8").replace("\r\n", "\n").encode()).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    output = pathlib.Path(args.output).resolve()
    allowed = ROOT / "docs/progress/evidence/f2-point-2026-10-12"
    if output.parent != allowed.resolve() or not re.fullmatch(r"(?:final|wip)[a-z0-9-]*-python\.json", output.name):
        parser.error("fresh named report in this batch directory required")
    if output.exists() or output.is_symlink():
        parser.error("preserve existing report")
    path = ROOT / "tests/vectors/cryptography/bls/point-v0.1.json"
    if path.stat().st_size > 1024 * 1024:
        raise ValueError("fixture budget")
    doc = json.loads(path.read_bytes())
    if set(doc) != {"format", "version", "vectors"} or doc["format"] != "superfast.f2.point-vectors.v1" or doc["version"] != "0.1.0":
        raise ValueError("fixture metadata")
    if len(doc["vectors"]) != 28 or len({v["id"] for v in doc["vectors"]}) != 28:
        raise ValueError("complete unique corpus")
    rows = []
    for v in doc["vectors"]:
        if set(v) != {"id", "group", "hex", "expected"} or v["group"] not in {"G1", "G2"}:
            raise ValueError("exact vector fields")
        result, _ = parse(bytes.fromhex(v["hex"]), v["group"])
        rows.append({"id": v["id"], "result": "passed" if result == v["expected"] else "failed", "actual": result})
    files = ["tests/vectors/cryptography/bls/point_reference.py", "tests/vectors/cryptography/bls/point-v0.1.json",
             "docs/protocol-freeze/bls-native-validation.md", "tests/protocol/bls-point-candidate/points.go"]
    passed = all(v["result"] == "passed" for v in rows)
    report = {"result": "passed" if passed else "failed", "actualExitCode": 0 if passed else 1,
              "scope": "28 separate stdlib finite-field/on-curve/order/encoding facts, same author. No pairing, PoP, message signature or professional approval.",
              "runtime": sys.version, "executable": sys.executable, "command": sys.argv, "rows": rows,
              "sourceHashes": [{"path": p, "mode": "sha256-utf8-LF", "sha256": lf_digest(ROOT / p)} for p in files]}
    with output.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(report, stream, indent=2)
        stream.write("\n")
    print(json.dumps({"result": report["result"], "rows": len(rows)}))
    return report["actualExitCode"]


if __name__ == "__main__":
    sys.exit(main())
