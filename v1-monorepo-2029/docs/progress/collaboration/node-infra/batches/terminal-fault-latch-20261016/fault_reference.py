"""Independent local fault-record bytes, without Go-produced expectations."""
import hashlib,json,pathlib,struct,sys
def seal(b):return b+hashlib.sha256(b).digest()
network=b'\x01'+bytes(31)+b'\x02'+bytes(31)+b'\x03'+bytes(31)
def record(boot,clean=False,storage=0x44):return seal(b'SFINFRA1'+struct.pack('<H',1)+network+bytes([storage])*32+b'\x55'*32+struct.pack('<Q',boot)+bytes([clean]))
first=record(1)
def fault(kind,attempt=None):return seal(b'SFFAIL01'+struct.pack('<H',1)+first+(attempt or record(7,kind==2))+struct.pack('<QQ',0,123)+bytes([kind]))
cases=[fault(k) for k in [1,2,3]];bad=[]
def alter(name,offset,value):
    b=bytearray(cases[0][:449]);b[offset]=value;bad.append(dict(name=name,hex=seal(b).hex()))
for name,offset,value in [('version',8,2),('kind_zero',448,0),('kind_unknown',448,4),('root_inode_zero',440,0),('identity_checksum',220,7),('attempt_checksum',431,7)]:alter(name,offset,value)
bad.append(dict(name='different_storage',hex=fault(1,record(7,storage=0x45)).hex()))
for name,b in [('short',cases[0][:-1]),('long',cases[0]+b'\0'),('checksum',cases[0][:-1]+bytes([cases[0][-1]^1]))]:bad.append(dict(name=name,hex=b.hex()))
assert all(len(b)==481 for b in cases)
out=pathlib.Path(__file__).resolve().parents[6]/'native/node-runtime/internal/boot/testdata/terminal-fault-v1.json'
s=json.dumps(dict(publicTestDataOnly=True,cases=[b.hex() for b in cases],invalid=bad),indent=2)+'\n'
if '--write' in sys.argv:out.write_text(s,encoding='utf-8')
assert out.read_text(encoding='utf-8')==s
print(json.dumps(dict(bytes=481,invalid=len(bad),firstSha256=hashlib.sha256(cases[0]).hexdigest())))
