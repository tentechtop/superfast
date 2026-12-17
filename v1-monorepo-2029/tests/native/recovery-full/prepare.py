"""Prepare fixed PUBLIC native facts; never runs a normalizer, KDF, ECC or C output."""
from pathlib import Path
import hashlib
import json
import struct

ROOT=Path(__file__).resolve().parents[3]
OUT=ROOT/".build/native-recovery-full-2026-10-16/vectors"
OUT.mkdir(parents=True,exist_ok=True)
corpus_path=ROOT/"tests/vectors/wallet/wallet-recovery-v0.1.json"
corpus=json.loads(corpus_path.read_text(encoding="utf-8"))
assert corpus["publicTestDataOnly"] and corpus["unicodeVersion"]=="15.0.0"
norm_path=ROOT/".build/native-recovery-full-2026-10-16/deps/NormalizationTest-15.0.0.txt"
norm=norm_path.read_bytes()
assert hashlib.sha256(norm).hexdigest()=="fb9ac8cc154a80cad6caac9897af55a4e75176af6f4e2bb6edc2bf8b1d57f326"
norm_rows=[]
for line in norm.decode("utf-8").splitlines():
    line=line.split("#",1)[0].strip()
    if not line or line.startswith("@"): continue
    columns=[bytes("".join(chr(int(cp,16)) for cp in part.split()),"utf-8") for part in line.split(";")[:5]]
    assert len(columns)==5
    for value in columns:
        assert b"\0" not in value and len(value)<=1024 and len(columns[4])<=1024
        norm_rows.append((value,columns[4]))
with (OUT/"normalization.bin").open("wb") as f:
    f.write(b"SFNFKD15"+struct.pack("<I",len(norm_rows)))
    for source,expected in norm_rows: f.write(struct.pack("<HH",len(source),len(expected))+source+expected)
blob=bytearray()
def store(value):
    offset=len(blob);blob.extend(value);return offset
def cbytes(value): return "{"+",".join("0x%02x"%b for b in value)+"}"
def size(n): return "SIZE_MAX" if n<0 else str(n)
rows=[]
for case in corpus["cases"]:
    mnemonic=bytes.fromhex(case["mnemonicHex"]);phrase=bytes.fromhex(case["passphraseHex"])
    mo,po=store(mnemonic),store(phrase)
    expected=case.get("expected") or {}
    normalized=bytes.fromhex(case.get("expectedNormalizedPassphraseHex",""))
    no=store(normalized) if "expectedNormalizedPassphraseHex" in case else -1
    rows.append("{"+json.dumps(case["id"])+",%d,%d,%d,%d,UINT32_C(%d),%s,%s,NRF_%s,"%(mo,len(mnemonic),po,len(phrase),case["index"],size(case["maxMnemonicBytes"]),size(case["maxPassphraseBytes"]),case["expectedCode"])+cbytes(bytes.fromhex(expected.get("publicKeyHex","00"*65)))+","+cbytes(bytes.fromhex(expected.get("addressHex","00"*20)))+",%s,%d},"%(size(no),len(normalized)))
official=[]
for anchor in corpus["officialAnchors"]:
    source=next(x for x in corpus["cases"] if x["id"]==anchor["id"]+"-path-zero")
    entropy=bytes.fromhex(anchor["entropyHex"])
    official.append("{"+cbytes(entropy)+",%d,"%len(entropy)+cbytes(bytes.fromhex(anchor["seedHex"]))+","+cbytes(bytes.fromhex(source["expected"]["addressHex"]))+"},")
text=["/* Fixed public corpus and official Unicode15 facts; no native output read. */",
      "typedef struct { const char *id;size_t mo,ml,po,pl;uint32_t index;size_t mlimit,plimit;nrf_code code;uint8_t pub[65],addr[20];size_t no,nl; } full_case;",
      "static const uint8_t full_blob[]="+cbytes(blob)+";",
      "static const full_case full_cases[]={",*rows,"};",
      "typedef struct { uint8_t entropy[32];size_t length;uint8_t seed[64],address[20]; } official_case;",
      "static const official_case official_cases[]={",*official,"};",""]
(OUT/"full_vectors.h").write_bytes("\n".join(text).encode())
facts={"publicTestDataOnly":True,"fixedEndToEndCases":len(rows),"officialEntropySeedAddressCases":len(official),
       "normalizationRows":len(norm_rows)//5,"normalizationChecks":len(norm_rows),
       "sourceHash":hashlib.sha256(corpus_path.read_bytes()).hexdigest(),"unicodeTestHash":hashlib.sha256(norm).hexdigest(),
       "outputs":{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (OUT/"full_vectors.h",OUT/"normalization.bin")},
       "sourceNotReexecuted":["old Go recovery","old Python normalization or KDF","old 72 seed-only C suite"],
       "normalizerOrKdfExecuted":False}
(OUT/"facts.json").write_text(json.dumps(facts,indent=2)+"\n",encoding="utf-8")
print(json.dumps(facts))
