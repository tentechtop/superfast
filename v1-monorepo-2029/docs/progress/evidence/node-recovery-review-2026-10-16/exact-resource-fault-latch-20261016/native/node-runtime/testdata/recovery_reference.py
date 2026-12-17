"""New recovery facts reuse existing independent PUBLIC_TEST signed log bytes.
No new Go implementation is read, and no key or signature is generated.
"""
import hashlib
import importlib.util
import json
import pathlib
import struct

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
old_path = ROOT / "tests/vectors/transactions/signed-journal-v0.1.json"
source = json.loads(old_path.read_text(encoding="utf-8"))
spec = importlib.util.spec_from_file_location("old_signed_reference", old_path.with_name("signed_journal_reference.py"))
old = importlib.util.module_from_spec(spec)
spec.loader.exec_module(old)

def raw(text):
    return list(bytes.fromhex(text))

def given(state):
    scope, params = state["scope"], state["parameters"]
    return {"Scope": {"Network": {"NetworkID": raw(scope["networkIDHex"]),
                                 "ChainIDLE": raw(scope["chainIDLEHex"]),
                                 "GenesisHash": raw(scope["genesisHashHex"])},
                      "RulesDigest": raw(scope["rulesDigestHex"]), "Height": int(scope["height"])},
            "Parameters": {"MinimumBalanceLE": raw(params["minimumBalanceLEHex"]),
                           "MaxValidSpan": int(params["maxValidSpan"]), "MaxTxUnits": int(params["maxTxUnits"]),
                           "TransferUnits": int(params["transferUnits"]), "CloseUnits": int(params["closeUnits"]),
                           "UnitPriceLE": raw(params["unitPriceLEHex"])},
            "Accounts": [{"Address": raw(a["addressHex"]), "Category": a["category"], "Presence": a["presence"],
                          "BalanceLE": raw(a["balanceLEHex"]), "NextNonce": int(a["nextNonce"]),
                          "Generation": int(a["generation"])} for a in state["accounts"]],
            "FeeTotalLE": raw(state["feeTotalLEHex"])}

def scenario(s):
    return {"id": s["id"],
            "config": {"Format": "superfast.infra.development-recovery.v1",
                       "Namespace": raw(s["namespaceHex"]), "Given": given(s["initial"])},
            "states": [{"fileHex": step["fileHex"], "given": given(step["state"]),
                        "revision": step["state"]["revision"],
                        "stateID": hashlib.sha256(old.bootstrap(step["state"], s["namespaceHex"])).hexdigest(),
                        "fileHash": hashlib.sha256(bytes.fromhex(step["fileHex"])).hexdigest()}
                       for step in s["steps"]]}

facts = [scenario(s) for s in source["scenarios"]]
competition = source["competition"]
fork = {"config": {"Format": "superfast.infra.development-recovery.v1", "Namespace": raw(competition["namespaceHex"]),
                   "Given": given(competition["initial"])},
        "files": [s["fileHex"] for s in competition["alternatives"]]}
second = source["scenarios"][0]["steps"][1]
tail, _ = old.frame(bytes.fromhex(second["payloadHex"]), 2,
                    bytes.fromhex(competition["alternatives"][1]["digestHex"]))
fork["extendedFile"] = (bytes.fromhex(fork["files"][1]) + tail).hex()
bad_signature = next(s["fileHex"] for s in source["replayCases"]
                     if s["id"] == "invalid-signature-in-self-consistent-outer-frame")
# Independent exact local ReplayPoint vector, including u64 little-endian anchors.
body = (b"SFRPLY01" + struct.pack("<H", 1) + b"\x11"*32 + b"\x22"*32 + b"\x33"*32
        + struct.pack("<QQ", 7, 1234) + b"\x44"*32)
assert len(body) == 154 and body[106:114].hex() == "0700000000000000"
out = {"publicTestDataOnly": True, "sourceSha256": hashlib.sha256(old_path.read_bytes()).hexdigest(),
       "scenarios": facts, "fork": fork, "badSignatureFile": bad_signature,
       "checkpointHex": (body + hashlib.sha256(body).digest()).hex()}
HERE.joinpath("recovery-v1.json").write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8")
print("reused 2 public signed-journal scenarios, 5 complete state facts and 2 valid competing histories; new 186-byte checkpoint vector")
