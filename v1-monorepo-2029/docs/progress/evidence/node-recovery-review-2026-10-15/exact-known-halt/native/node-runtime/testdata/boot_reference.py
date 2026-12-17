"""Public local-format vector from the written contract, independent of Go code.
Run from this directory; never reads implementation or existing outputs.
"""
import hashlib
import json
import pathlib
import struct

body = (b"SFINFRA1" + struct.pack("<H", 1) + bytes([0x11]) * 32
        + b"\x01" + bytes(31) + bytes([0x33]) * 32
        + bytes([0x44]) * 32 + bytes([0x55]) * 32
        + struct.pack("<Q", 0x0102030405060708) + b"\x01")
assert len(body) == 179
raw = body + hashlib.sha256(body).digest()
assert raw[170:178].hex() == "0807060504030201"
out = {"format": "SFINFRA1", "length": 211, "hex": raw.hex(),
       "bootSequence": "72623859790382856", "clean": True,
       "networkId": "11" * 32, "chainIdLE": "01" + "00" * 31,
       "genesisHash": "33" * 32, "storageId": "44" * 32, "runId": "55" * 32}
pathlib.Path(__file__).with_name("boot-v1.json").write_text(
    json.dumps(out, indent=2) + "\n", encoding="utf-8")
print("public boot vector: 211 bytes; independent little-endian anchor verified")
