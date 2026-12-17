"""Independent, public TEST-only timeout-certificate journal facts.

Builds only the new composition facts. It never imports Go, runs an old suite,
reads real keys, authenticates history, or creates a production signing API.
The parent runner performs --generate once and captures both original streams.
"""

import argparse
import copy
from datetime import datetime, timezone
import hashlib
import importlib.metadata
import json
from pathlib import Path
import struct
import sys


ROOT = Path(__file__).resolve().parents[3]
CORPUS = ROOT / "tests/vectors/consensus/timeout-journal-v0.1.json"
CONTRACT = "docs/protocol-freeze/timeout-entry-journal-candidate.md"
CONTRACT_SHA256 = "d5ab3b8359dabdeffce6b61951598aaa75abf6e3d8f28a8b0f8619a762f3dd4b"
ZERO = "00" * 32
MAX_U64 = (1 << 64) - 1
SOURCE_PATHS = [
    CONTRACT,
    "docs/protocol-freeze/encoding-layouts-v1.md",
    "docs/protocol-freeze/consensus-identity-v1.md",
    "docs/protocol-freeze/complete-message-layouts.md",
    "docs/protocol-freeze/complete-certificates.md",
    "docs/protocol-freeze/bls-suite-v1.md",
    "docs/protocol-freeze/durable-log-candidate.md",
    "tests/vectors/encoding/context-v0.1.json",
    "tests/vectors/cryptography/bls/certificate-v0.1.json",
    "tests/vectors/cryptography/bls/verify-v0.1.json",
]
CONTEXT_KEYS = (
    "networkID", "chainIDLE", "genesisHash", "height", "rulesDigest",
    "setDigest", "parentHash",
)
FLAGS = {
    "trust": "unverified_given_history", "localDurable": True,
    "historyAuthenticated": False, "signingAuthorized": False,
    "finalized": False, "fundsAuthorized": False,
}
DEFAULT_LIMITS = {
    "maxPayloadBytes": "65536", "maxRecords": "256",
    "maxLogBytes": "67108864",
}


def sha(raw):
    return hashlib.sha256(raw).digest()


def fixed(value, size):
    raw = bytes.fromhex(value)
    assert len(raw) == size
    return raw


def uint(value, width):
    number = int(value)
    assert 0 <= number < (1 << (8 * width))
    return number.to_bytes(width, "little")


def context_bytes(context):
    assert set(context) == set(CONTEXT_KEYS)
    raw = b"".join(uint(context[k], 8) if k == "height" else fixed(context[k], 32)
                   for k in CONTEXT_KEYS)
    assert len(raw) == 200
    return raw


def bootstrap_bytes(bootstrap):
    members = sorted(bootstrap["members"], key=lambda m: fixed(m["idHex"], 32))
    assert 0 < len(members) <= 4096
    assert len({m["idHex"] for m in members}) == len(members)
    assert len({m["keyIDHex"] for m in members}) == len(members)
    assert len({m["publicKeyHex"] for m in members}) == len(members)
    namespace = fixed(bootstrap["namespaceHex"], 32)
    assert namespace != bytes(32)
    raw = b"SFCTBOOT" + struct.pack("<HH", 1, 1) + namespace
    raw += context_bytes(bootstrap["context"]) + struct.pack("<I", len(members))
    for member in members:
        assert 0 < int(member["weight"]) < (1 << 256)
        raw += fixed(member["idHex"], 32) + fixed(member["keyIDHex"], 32)
        raw += uint(member["weight"], 32) + fixed(member["publicKeyHex"], 48)
        raw += fixed(member["popHex"], 96)
    assert len(raw) == 248 + 240 * len(members)
    return raw


def header_bytes(bootstrap):
    context = bootstrap["context"]
    raw = b"SFDLOG01" + struct.pack("<H", 1)
    raw += b"".join(fixed(context[k], 32)
                    for k in ("networkID", "chainIDLE", "genesisHash"))
    raw += sha(bootstrap_bytes(bootstrap))
    assert len(raw) == 138
    return raw


def exit_bytes(context, target):
    raw = b"SFCPRE01" + struct.pack("<HB", 1, 3)
    raw += context_bytes(context) + uint(target, 8)
    assert len(raw) == 219
    return raw


def payload_bytes(target, tc):
    raw = b"SFCTAPP1" + struct.pack("<HQI", 1, int(target), len(tc)) + tc
    assert len(raw) == 22 + len(tc)
    return raw


def frame_bytes(sequence, previous, payload):
    body = b"SFDREC01" + struct.pack("<HQ", 1, sequence) + previous
    body += struct.pack("<I", len(payload)) + payload
    digest = sha(body)
    body += digest
    frame = struct.pack("<I", len(body)) + body
    assert len(frame) == 90 + len(payload)
    return frame, digest


def state_view(bootstrap, floor=0, sequence=0, digest=bytes(32), latest=b""):
    return {
        "context": copy.deepcopy(bootstrap["context"]),
        "namespaceHex": bootstrap["namespaceHex"],
        "journalIDHex": sha(bootstrap_bytes(bootstrap)).hex(),
        "memberCount": str(len(bootstrap["members"])),
        "totalWeight": str(sum(int(m["weight"]) for m in bootstrap["members"])),
        "viewFloor": str(floor), "sequence": str(sequence),
        "recordDigestHex": digest.hex(), "latestTCHex": latest.hex(),
        "meaning": "development_timeout_state",
        "cryptographicMatch": sequence > 0, **FLAGS,
    }


def entry_view(bootstrap, target, sequence, digest, tc, selected, count, replay=False):
    message = tc[13:232]
    return {
        "context": copy.deepcopy(bootstrap["context"]),
        "namespaceHex": bootstrap["namespaceHex"],
        "journalIDHex": sha(bootstrap_bytes(bootstrap)).hex(),
        "targetView": str(target), "sequence": str(sequence),
        "recordDigestHex": digest.hex(), "tcHex": tc.hex(),
        "exitBytesHex": message.hex(), "exitIDHex": sha(message).hex(),
        "totalWeight": str(sum(int(m["weight"]) for m in bootstrap["members"])),
        "selectedWeight": str(selected), "signerCount": str(count),
        "meaning": ("development_timeout_replay_view" if replay
                    else "development_timeout_append_receipt"),
        "cryptographicMatch": True, **FLAGS,
    }


class Refusal(Exception):
    pass


def reject(code):
    raise Refusal(code)


def verify_tc(bootstrap, raw, bls):
    """Exact old canonical TC and full given denominator, then genuine BLS."""
    if len(raw) > 844:
        reject("TC_LIMIT")
    if len(raw) < 13:
        reject("TC_TRUNCATED")
    if raw[:8] != b"SFCCER01":
        reject("TC_DOMAIN")
    if raw[8:10] != b"\x01\x00":
        reject("TC_VERSION")
    if raw[10] != 3:
        reject("TC_KIND")
    if raw[11:13] != b"\x01\x00":
        reject("TC_SUITE")
    members = sorted(bootstrap["members"], key=lambda m: fixed(m["idHex"], 32))
    bitmap_size = (len(members) + 7) // 8
    size = 332 + bitmap_size
    if len(raw) < size:
        reject("TC_TRUNCATED")
    if len(raw) > size:
        reject("TC_TRAILING")
    message = raw[13:232]
    if message[:8] != b"SFCPRE01":
        reject("TC_EXIT_DOMAIN")
    if message[8:10] != b"\x01\x00":
        reject("TC_EXIT_VERSION")
    if message[10] != 3:
        reject("TC_EXIT_PURPOSE")
    if message[11:211] != context_bytes(bootstrap["context"]):
        reject("TC_CONTEXT")
    declared_bitmap_size = int.from_bytes(raw[232:236], "little")
    if declared_bitmap_size > 512:
        reject("BITMAP_LIMIT_COLLECTION")
    if declared_bitmap_size > bitmap_size:
        reject("BITMAP_TRUNCATED")
    if declared_bitmap_size < bitmap_size:
        reject("BITMAP_TRAILING")
    bitmap = raw[236:236 + bitmap_size]
    if len(members) % 8 and bitmap[-1] >> (len(members) % 8):
        reject("BITMAP_PADDING")
    chosen = [m for i, m in enumerate(members) if bitmap[i // 8] & (1 << (i % 8))]
    total = sum(int(m["weight"]) for m in members)
    selected = sum(int(m["weight"]) for m in chosen)
    if 3 * selected <= 2 * total:
        reject("QUORUM")
    if not bls.FastAggregateVerify(
            [fixed(m["publicKeyHex"], 48) for m in chosen], message, raw[-96:]):
        reject("BLS_VERIFY")
    return int.from_bytes(message[211:219], "little"), selected, len(chosen)


def history(bootstrap, tcs, bls):
    header = header_bytes(bootstrap)
    previous, floor = sha(header), 0
    log, rows = bytearray(header), []
    state = state_view(bootstrap)
    for sequence, tc in enumerate(tcs, 1):
        target, selected, count = verify_tc(bootstrap, tc, bls)
        if target <= floor:
            reject("NO_ADVANCE")
        payload = payload_bytes(target, tc)
        frame, digest = frame_bytes(sequence, previous, payload)
        log += frame
        state = state_view(bootstrap, target, sequence, digest, tc)
        rows.append({
            "id": f"target-{target}", "tcHex": tc.hex(),
            "payloadHex": payload.hex(), "frameHex": frame.hex(),
            "receipt": entry_view(bootstrap, target, sequence, digest, tc, selected, count),
            "replay": entry_view(bootstrap, target, sequence, digest, tc, selected, count, True),
            "state": state,
        })
        previous, floor = digest, target
    return rows, bytes(log), state


def replay_failure(bootstrap, wire, bls):
    """Only the bounded new fixed malformed examples, never old suite replay."""
    header = header_bytes(bootstrap)
    if len(wire) < 138 or wire[:138] != header:
        return "LOG_HEADER"
    cursor, sequence, floor, previous = 138, 0, 0, sha(header)
    while cursor < len(wire):
        if len(wire) - cursor < 4:
            return "LOG_CORRUPT"
        size = int.from_bytes(wire[cursor:cursor + 4], "little")
        cursor += 4
        if size < 86 or cursor + size > len(wire):
            return "LOG_CORRUPT"
        body = wire[cursor:cursor + size]
        cursor += size
        payload_size = int.from_bytes(body[50:54], "little")
        sequence += 1
        if (body[:10] != b"SFDREC01\x01\x00"
                or int.from_bytes(body[10:18], "little") != sequence
                or body[18:50] != previous or payload_size + 86 != size
                or sha(body[:-32]) != body[-32:]):
            return "LOG_CORRUPT"
        previous = body[-32:]
        payload = body[54:-32]
        if (len(payload) < 22 or payload[:10] != b"SFCTAPP1\x01\x00"
                or int.from_bytes(payload[18:22], "little") != len(payload) - 22):
            return "REPLAY_FRAME"
        target = int.from_bytes(payload[10:18], "little")
        try:
            actual, _, _ = verify_tc(bootstrap, payload[22:], bls)
        except Refusal as error:
            return "REPLAY_" + str(error)
        if target != actual:
            return "REPLAY_TARGET"
        if target <= floor:
            return "REPLAY_NO_ADVANCE"
        floor = target
    return None


def binding(path):
    raw = path.read_bytes()
    return {"path": path.relative_to(ROOT).as_posix(), "bytes": len(raw),
            "sha256": sha(raw).hex()}


def changed(raw, offset):
    value = bytearray(raw)
    value[offset] ^= 1
    return bytes(value)


def build(bls):
    old = json.loads((ROOT / SOURCE_PATHS[-2]).read_text(encoding="utf-8"))
    crypto = json.loads((ROOT / SOURCE_PATHS[-1]).read_text(encoding="utf-8"))
    contexts = json.loads((ROOT / SOURCE_PATHS[-3]).read_text(encoding="utf-8"))
    context = next(v["context"] for v in contexts["vectors"] if v["id"] == "prepare-distinct")
    keys = {key["id"]: key for key in crypto["keys"]}
    assert old["keys"] == crypto["keys"]
    members = [
        {"idHex": m["idHex"], "keyIDHex": m["keyIDHex"], "weight": m["weight"],
         "publicKeyHex": keys[m["keyId"]]["publicKeyHex"],
         "popHex": keys[m["keyId"]]["popHex"]}
        for m in old["members"]
    ]
    bootstrap = {"namespaceHex": "a5" + "00" * 31,
                 "context": context, "members": members}
    # These four fixed public PoPs are input facts for this new bootstrap.
    # This is not execution of the old 22 PoP/aggregate acceptance suite.
    for member in members:
        assert bls.PopVerify(fixed(member["publicKeyHex"], 48), fixed(member["popHex"], 96))
    tcs = []
    for target in (1, 2, MAX_U64):
        message = exit_bytes(context, target)
        # Public TEST scalars from the old fixed corpus only; never KeyGen.
        signature = bytes(bls.Aggregate([bls.Sign(1, message), bls.Sign(2, message)]))
        tc = b"SFCCER01" + struct.pack("<HBH", 1, 3, 1)
        tc += message + struct.pack("<I", 1) + b"\x03" + signature
        assert len(tc) == 333
        assert verify_tc(bootstrap, tc, bls) == (target, 70, 2)
        tcs.append(tc)
    steps, complete_log, final_state = history(bootstrap, tcs, bls)
    bootstraps = []

    def boot(identifier, value):
        canonical = bootstrap_bytes(value)
        bootstraps.append({"id": identifier, "bootstrap": value, "expected": {
            "ok": True, "errorCode": None, "canonicalHex": canonical.hex(),
            "journalIDHex": sha(canonical).hex(), "headerHex": header_bytes(value).hex(),
            "state": state_view(value),
        }})

    boot("base", copy.deepcopy(bootstrap))
    reordered = copy.deepcopy(bootstrap)
    reordered["members"].reverse()
    boot("same-state-different-order", reordered)
    weight = copy.deepcopy(bootstrap)
    weight["members"][0]["weight"] = "41"
    boot("changed-weight", weight)
    swapped = copy.deepcopy(bootstrap)
    for key in ("publicKeyHex", "popHex"):
        swapped["members"][0][key], swapped["members"][1][key] = (
            swapped["members"][1][key], swapped["members"][0][key])
    boot("changed-key-binding", swapped)
    profile = copy.deepcopy(bootstrap)
    profile["context"]["rulesDigest"] = changed(fixed(context["rulesDigest"], 32), 0).hex()
    boot("changed-given-rules-profile", profile)
    exact = copy.deepcopy(bootstrap)
    for member, w in zip(exact["members"], (30, 30, 20, 10)):
        member["weight"] = str(w)
    boot("exact-two-thirds-denominator", exact)
    base_id = bootstraps[0]["expected"]["journalIDHex"]
    assert bootstraps[1]["expected"]["journalIDHex"] == base_id
    assert all(b["expected"]["journalIDHex"] != base_id for b in bootstraps[2:])
    append_cases = []

    def refusal(identifier, raw, code, initial=(), bootstrap_id="base", limits=None):
        value = next(b["bootstrap"] for b in bootstraps if b["id"] == bootstrap_id)
        _, initial_log, state = history(value, list(initial), bls)
        try:
            target, _, _ = verify_tc(value, raw, bls)
            if target <= int(state["viewFloor"]):
                reject("NO_ADVANCE")
            if limits is not None and len(initial) >= int(limits["maxRecords"]):
                reject("LOG_LIMIT")
        except Refusal as error:
            assert str(error) == code, (identifier, str(error), code)
        else:
            raise AssertionError((identifier, "expected refusal"))
        append_cases.append({"id": identifier, "bootstrapID": bootstrap_id,
                             "initialTCHex": [raw.hex() for raw in initial],
                             "tcHex": raw.hex(), "limits": limits,
                             "expected": {"ok": False, "errorCode": code,
                                          "receipt": None, "state": state,
                                          "logHex": initial_log.hex()}})

    offsets = {"networkID": 24, "chainIDLE": 87, "genesisHash": 88,
               "height": 120, "rulesDigest": 128, "setDigest": 160,
               "parentHash": 192}
    for field, offset in offsets.items():
        refusal("context-" + field, changed(tcs[0], offset), "TC_CONTEXT")
    refusal("wrong-certificate-kind", changed(tcs[0], 10), "TC_KIND")
    padding = bytearray(tcs[0]); padding[236] |= 0x80
    refusal("noncanonical-bitmap-padding", bytes(padding), "BITMAP_PADDING")
    refusal("trailing-certificate-byte", tcs[0] + b"\x00", "TC_TRAILING")
    bad_signature = tcs[0][:-96] + tcs[1][-96:]
    refusal("valid-point-wrong-exit-signature", bad_signature, "BLS_VERIFY")
    refusal("exact-two-thirds-full-denominator", tcs[0], "QUORUM",
            bootstrap_id="exact-two-thirds-denominator")
    sparse = bytearray(tcs[0]); sparse[236] = 1
    refusal("sparse-signers-offline-weight-retained", bytes(sparse), "QUORUM")
    refusal("same-target-after-two-acks", tcs[1], "NO_ADVANCE", tcs[:2])
    refusal("late-lower-target-after-two-acks", tcs[0], "NO_ADVANCE", tcs[:2])
    refusal("max-target-cannot-advance-again", tcs[2], "NO_ADVANCE", tcs)
    cap = dict(DEFAULT_LIMITS); cap["maxRecords"] = "1"
    refusal("record-budget-no-write", tcs[1], "LOG_LIMIT", tcs[:1], limits=cap)
    replay_cases = []

    def replay(identifier, wire, code):
        assert replay_failure(bootstrap, wire, bls) == code, identifier
        replay_cases.append({"id": identifier, "bootstrapID": "base", "logHex": wire.hex(),
                             "expected": {"ok": False, "errorCode": code, "state": None}})

    def single(payload):
        header = header_bytes(bootstrap)
        frame, _ = frame_bytes(1, sha(header), payload)
        return header + frame

    assert replay_failure(bootstrap, complete_log, bls) is None
    replay("complete-file-truncated-tail", complete_log[:-1], "LOG_CORRUPT")
    replay("different-bootstrap-header", header_bytes(weight), "LOG_HEADER")
    replay("self-consistent-bad-frame-domain", single(changed(payload_bytes(1, tcs[0]), 0)), "REPLAY_FRAME")
    replay("self-consistent-target-mismatch", single(payload_bytes(2, tcs[0])), "REPLAY_TARGET")
    replay("self-consistent-bad-signature", single(payload_bytes(1, bad_signature)), "REPLAY_BLS_VERIFY")
    replay("self-consistent-context-mismatch", single(payload_bytes(1, changed(tcs[0], 87))), "REPLAY_TC_CONTEXT")
    first, last = frame_bytes(1, sha(header_bytes(bootstrap)), payload_bytes(1, tcs[0]))
    second, _ = frame_bytes(2, last, payload_bytes(1, tcs[0]))
    replay("self-consistent-non-increasing-target", header_bytes(bootstrap) + first + second, "REPLAY_NO_ADVANCE")
    replay("self-consistent-wrong-kind", single(payload_bytes(1, changed(tcs[0], 10))), "REPLAY_TC_KIND")
    count = len(bootstraps) + 1 + len(append_cases) + len(replay_cases)
    assert count == 32
    return {
        "format": "superfast.f1-f7.timeout-journal-vectors.v1", "version": "0.1.0",
        "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "sourceInputs": [binding(ROOT / path) for path in SOURCE_PATHS],
        "scope": {
            "candidateOnly": True, "authority": "none", "publicTestScalarsOnly": True,
            "historyAuthenticated": False, "signingAuthorized": False,
            "finalityVerified": False, "fundsAuthorized": False,
            "localExitIntentImplemented": False, "wholeConsensusImplemented": False,
        },
        "bootstraps": bootstraps,
        "histories": [{"id": "advance-one-two-max", "bootstrapID": "base", "steps": steps,
                       "logHex": complete_log.hex(), "expectedState": final_state}],
        "appendCases": append_cases, "replayCases": replay_cases,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--library-root", required=True)
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    if not args.generate:
        raise SystemExit("This single-generation composition tool requires --generate; old suites are never run.")
    output = Path(args.output)
    if not output.is_absolute():
        output = ROOT / output
    assert not CORPUS.exists() and not output.exists(), "WX generation must not overwrite prior facts"
    assert sha((ROOT / CONTRACT).read_bytes()).hex() == CONTRACT_SHA256, "contract changed before generation"
    library = Path(args.library_root).resolve()
    sys.path.insert(0, str(library))
    import py_ecc
    from py_ecc.bls import G2ProofOfPossession as bls
    assert importlib.metadata.version("py-ecc") == "8.0.0"
    assert Path(py_ecc.__file__).resolve().is_relative_to(library)
    assert bls.DST == b"BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
    assert bls.POP_TAG == b"BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
    doc = build(bls)
    with CORPUS.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(doc, stream, indent=2); stream.write("\n")
    backend_sources = [Path(py_ecc.__file__),
                       library / "py_ecc/bls/ciphersuites.py",
                       library / "py_ecc/bls/hash_to_curve.py",
                       library / "py_ecc/bls/point_compression.py"]
    report = {
        "result": "passed", "command": sys.argv, "executable": sys.executable,
        "runtime": sys.version, "provider": "py-ecc==8.0.0", "oldSuitesExecuted": False,
        "facts": 32, "bootstrapCases": len(doc["bootstraps"]),
        "historySteps": len(doc["histories"][0]["steps"]),
        "appendRefusals": len(doc["appendCases"]), "replayRefusals": len(doc["replayCases"]),
        "newExitMessagesSigned": 3, "newPublicTestSignatures": 6,
        "givenBootstrapPoPsChecked": 4,
        "contractClarification": (
            "Before generation only: replay validates payload shape, then complete TC "
            "decode/context/quorum/BLS, then target equality, then strict advancement. "
            "Earlier ambiguous prose was clarified without an executed failure or changed facts."
        ),
        "sourceBindings": [binding(Path(__file__)), binding(CORPUS), *doc["sourceInputs"]],
        "providerBindings": [{"path": str(path), "bytes": path.stat().st_size,
                              "sha256": sha(path.read_bytes()).hex()} for path in backend_sources],
        "notRun": ["Go/native consumer", "old crypto suites", "authenticated historical membership",
                   "unique effective stake ownership", "production signing", "local EXIT intent",
                   "full vote/lock/finality/recovery", "anti-rollback/global fencing", "race",
                   "physical power failure", "Android/iOS", "real funds", "professional review"],
    }
    with output.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(report, stream, indent=2); stream.write("\n")
    print(json.dumps({"result": "passed", "facts": 32, "historySteps": 3,
                      "appendRefusals": len(doc["appendCases"]),
                      "replayRefusals": len(doc["replayCases"])}))


if __name__ == "__main__":
    main()
