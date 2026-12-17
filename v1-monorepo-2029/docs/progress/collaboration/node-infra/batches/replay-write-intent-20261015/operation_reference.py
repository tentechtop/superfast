"""Independent public byte anchor for the specified local 626-byte operation."""
import hashlib
import json
import pathlib
import struct

def sealed(body):
    return body+hashlib.sha256(body).digest()

network = b"\x01"+bytes(31)+b"\x02"+bytes(31)+b"\x03"+bytes(31)
run = sealed(b"SFINFRA1"+struct.pack("<H",1)+network+b"\x44"*32+b"\x55"*32+struct.pack("<Q",7)+b"\0")
def point(state, revision, size, file_hash):
    return sealed(b"SFRPLY01"+struct.pack("<H",1)+b"\x66"*32+b"\x77"*32+bytes([state])*32+struct.pack("<QQ",revision,size)+bytes([file_hash])*32)
p1, p2 = point(0x88,1,680,0x99),point(0xaa,2,1222,0xbb)
def operation(before, after, run_bytes=run):
    return sealed(b"SFRWOP01"+struct.pack("<H",1)+run_bytes+bytes([before is not None])+(before or bytes(186))+after)
first,second = operation(None,p1),operation(p1,p2)
bad=[]
def altered(name, offset, byte, raw=first):
    b=bytearray(raw[:594]);b[offset]=byte
    bad.append({"name":name,"hex":sealed(b).hex()})
altered("version",8,2)
altered("existence",221,2)
altered("nonzero_absent_before",222,1)
bad.append({"name":"clean_run","hex":operation(None,p1,sealed(run[:178]+b"\x01")).hex()})
bad.append({"name":"noop","hex":operation(p1,p1).hex()})
bad.append({"name":"regressed_revision","hex":operation(p2,p1).hex()})
bad.append({"name":"same_revision_changed_state","hex":operation(p1,point(0xaa,1,680,0x99)).hex()})
bad.append({"name":"higher_without_bytes","hex":operation(p1,point(0xaa,2,680,0x99)).hex()})
bad.append({"name":"truncated","hex":first[:-1].hex()})
bad.append({"name":"extra","hex":(first+b"\0").hex()})
bad.append({"name":"checksum","hex":(first[:-1]+bytes([first[-1]^1])).hex()})
assert len(first)==626 and len(run)==211 and len(p1)==186
out=pathlib.Path(__file__).resolve().parents[6]/"native/node-runtime/internal/boot/testdata/replay-write-v1.json"
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(json.dumps({"publicTestDataOnly":True,"first":first.hex(),"second":second.hex(),"invalid":bad},indent=2)+"\n",encoding="utf-8")
print(json.dumps({"bytes":len(first),"invalidCases":len(bad),"firstSha256":hashlib.sha256(first).hexdigest()}))
