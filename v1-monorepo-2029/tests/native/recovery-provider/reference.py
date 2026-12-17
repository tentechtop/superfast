"""PUBLIC TESTS ONLY. Reuses existing independent public ECC/legacy Keccak.
No normalization/PBKDF2 rerun, no production C output read, no real secret input.
"""
from pathlib import Path
import hashlib
import importlib.util
import json
import sys

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / "tests/vectors/wallet/wallet_recovery_reference.py"
spec = importlib.util.spec_from_file_location("public_recovery_math", SOURCE)
ref = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ref)
OUT = ROOT / ".build/native-recovery-provider-2026-10-15/vectors"
OUT.mkdir(parents=True, exist_ok=True)
official_path = ROOT / "tests/vectors/wallet/official-bip39-english-v0.1.json"
official = json.loads(official_path.read_text(encoding="utf-8"))
assert official["publicTestDataOnly"] is True and len(official["vectors"]) == 24
profile = bytes.fromhex("40c160aa12946d15aabc2fb8c0eb11f049c494fda3f9317b875573f8e2c6e68e")


def identity(scalar):
    public = ref.public_bytes(scalar)
    return public, ref.keccak256(public[1:])[-20:]


def c_bytes(value):
    return "{" + ",".join("0x%02x" % b for b in value) + "}"


vectors = []
for anchor in official["vectors"]:
    seed = bytes.fromhex(anchor["seedHex"])
    for index in (0, 1, 2147483647):
        scalar, chain = ref.master(seed)
        for child in (0x8000002c, 0x8000003c, 0x80000000, 0, index):
            scalar, chain = ref.child(scalar, chain, child)
        public, address = identity(scalar)
        vectors.append({"id": anchor["id"] + "/" + str(index), "seed": seed.hex(),
                        "index": index, "public": public.hex(), "address": address.hex()})
seams = []
for tweak in (0, 1):
    scalar = 1
    outputs = [(1).to_bytes(32, "big") + bytes([0x31]) * 32]
    messages = []
    for step, child in enumerate((0x8000002c, 0x8000003c, 0x80000000, 0, 2147483647)):
        message = b"\0" + scalar.to_bytes(32, "big") if child >= 0x80000000 else ref.compressed_public(scalar)
        messages.append(message + child.to_bytes(4, "big"))
        outputs.append(tweak.to_bytes(32, "big") + bytes([0x32 + step]) * 32)
        scalar = (scalar + tweak) % ref.N
    public, address = identity(scalar)
    seams.append({"tweak": tweak, "outputs": [x.hex() for x in outputs],
                  "messages": [x.hex() for x in messages], "public": public.hex(), "address": address.hex()})
lines = ["/* Public independent facts; no production C outputs. */",
         "typedef struct { uint8_t seed[64]; uint32_t index; uint8_t pub[65], address[20]; } nr_vector;",
         "static const uint8_t expected_profile[32]=" + c_bytes(profile) + ";",
         "static const uint8_t public_order[32]=" + c_bytes(ref.N.to_bytes(32, "big")) + ";",
         "static const nr_vector nr_vectors[]={"]
for v in vectors:
    lines.append("{" + c_bytes(bytes.fromhex(v["seed"])) + ",UINT32_C(%d)," % v["index"] +
                 c_bytes(bytes.fromhex(v["public"])) + "," + c_bytes(bytes.fromhex(v["address"])) + "},")
lines += ["};", "typedef struct { uint8_t outputs[6][64], messages[5][37], pub[65], address[20]; } nr_seam_vector;",
          "static const nr_seam_vector nr_seams[]={"]
for s in seams:
    lines.append("{{" + ",".join(c_bytes(bytes.fromhex(x)) for x in s["outputs"]) + "},{" +
                 ",".join(c_bytes(bytes.fromhex(x)) for x in s["messages"]) + "}," +
                 c_bytes(bytes.fromhex(s["public"])) + "," + c_bytes(bytes.fromhex(s["address"])) + "},")
lines += ["};", ""]
(OUT / "nr_vectors.h").write_bytes("\n".join(lines).encode("utf-8"))
facts = {"publicTestDataOnly": True, "normalizationOrPBKDF2Executed": False,
         "vectors": vectors, "seams": seams,
         "sources": [{"path": str(p.relative_to(ROOT)), "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
                     for p in (Path(__file__), SOURCE, official_path, ref.KECCAK_SOURCE)],
         "headerSha256": hashlib.sha256((OUT / "nr_vectors.h").read_bytes()).hexdigest()}
(OUT / "facts.json").write_text(json.dumps(facts, indent=2) + "\n", encoding="utf-8")
print(json.dumps({"result": "passed", "officialSeedChildren": len(vectors), "independentRareSeams": len(seams),
                  "publicTestDataOnly": True, "headerSha256": facts["headerSha256"]}))
