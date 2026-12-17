"""Independent v2 extension bytes; v1 kind1..3 bytes stay unchanged."""
import hashlib,json,pathlib,struct,sys
def seal(b):return b+hashlib.sha256(b).digest()
network=b'\x01'+bytes(31)+b'\x02'+bytes(31)+b'\x03'+bytes(31)
def record(boot,clean=False):return seal(b'SFINFRA1'+struct.pack('<H',1)+network+b'\x44'*32+b'\x55'*32+struct.pack('<Q',boot)+bytes([clean]))
def fault(version,kind):return seal(b'SFFAIL01'+struct.pack('<H',version)+record(1)+record(7,kind==7)+struct.pack('<QQ',0,123)+bytes([kind]))
cases=[fault(2,k) for k in range(4,8)]
bad=[dict(name=n,hex=fault(v,k).hex()) for n,v,k in [('v1_new_kind',1,4),('v2_old_kind',2,1),('v2_unknown_kind',2,8),('future_version',3,4)]]
assert all(len(b)==481 for b in cases)
out=pathlib.Path(__file__).resolve().parents[6]/'native/node-runtime/internal/boot/testdata/resource-fault-v2.json'
s=json.dumps(dict(publicTestDataOnly=True,cases=[b.hex() for b in cases],invalid=bad),indent=2)+'\n'
if '--write' in sys.argv:out.write_text(s,encoding='utf-8')
assert out.read_text(encoding='utf-8')==s
print(json.dumps(dict(bytes=481,newKinds=[4,5,6,7],invalid=len(bad),firstSha256=hashlib.sha256(cases[0]).hexdigest())))
