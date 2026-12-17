"""Independent Python byte construction; no Go-generated expectations."""
import hashlib,json,pathlib,struct
def seal(b):return b+hashlib.sha256(b).digest()
network=b'\x01'+bytes(31)+b'\x02'+bytes(31)+b'\x03'+bytes(31)
identity=seal(b'SFINFRA1'+struct.pack('<H',1)+network+b'\x44'*32+b'\x55'*32+struct.pack('<Q',1)+b'\0')
header=b'SFDLOG01'+struct.pack('<H',1)+network+hashlib.sha256(b'SFREPLAY-WRITES-1'+b'\x44'*32).digest()
point=seal(b'SFRPLY01'+struct.pack('<H',1)+b'\x66'*32+b'\x77'*32+b'\x88'*32+struct.pack('<QQ',1,680)+b'\x99'*32)
def anchor(before):return seal(b'SFRENA01'+struct.pack('<H',1)+identity+struct.pack('<QQQQ',0,123,456,789)+header+bytes([before is not None])+(before or bytes(186)))
absent,present=anchor(None),anchor(point)
bad=[]
def altered(name,offset,value):
    b=bytearray(absent[:578]);b[offset]=value;bad.append(dict(name=name,hex=seal(b).hex()))
for name,offset,value in [('version',8,2),('exists',391,2),('absent_nonzero',392,1),('header_domain',263,5),('root_inode_zero',229,0),('identity_checksum',220,7),('log_inode_zero',245,0)]:
    if name=='log_inode_zero':
        b=bytearray(absent[:578]);b[245:253]=bytes(8);bad.append(dict(name=name,hex=seal(b).hex()))
    else:altered(name,offset,value)
b=bytearray(present[:578]);b[577]^=1;bad.append(dict(name='baseline_checksum',hex=seal(b).hex()))
for name,b in [('short',absent[:-1]),('long',absent+b'\0'),('checksum',absent[:-1]+bytes([absent[-1]^1]))]:bad.append(dict(name=name,hex=b.hex()))
assert len(absent)==610 and len(identity)==211 and len(header)==138 and len(point)==186
out=pathlib.Path(__file__).resolve().parents[6]/'native/node-runtime/internal/boot/testdata/replay-anchor-v1.json'
result=json.dumps(dict(publicTestDataOnly=True,absent=absent.hex(),present=present.hex(),invalid=bad),indent=2)+'\n'
# Read-only check during verification; explicit --write creates the initial vector.
import sys
if '--write' in sys.argv:out.write_text(result,encoding='utf-8')
assert out.read_text(encoding='utf-8')==result
print(json.dumps(dict(bytes=610,invalidCases=len(bad),absentSha256=hashlib.sha256(absent).hexdigest())))
