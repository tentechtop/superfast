"""Independent immutable enrollment and image bytes, no Go outputs."""
import hashlib,json,pathlib,struct,sys
def seal(b):return b+hashlib.sha256(b).digest()
network=b'\x01'+bytes(31)+b'\x02'+bytes(31)+b'\x03'+bytes(31)
identity=seal(b'SFINFRA1'+struct.pack('<H',1)+network+b'\x44'*32+b'\x55'*32+struct.pack('<Q',1)+b'\0')
intent=seal(b'SFENRL01'+struct.pack('<H',1)+identity+struct.pack('<QQ',0,123)+b'\x66'*32+b'\x77'*32+b'\x88'*32+struct.pack('<Q',138)+b'\x99'*32+b'\0'+bytes(16))
image=seal(b'SFENIM01'+struct.pack('<H',1)+intent+struct.pack('<QQQQ',0,456,0,789))
fault=seal(b'SFFAIL01'+struct.pack('<H',3)+identity+identity+struct.pack('<QQ',0,123)+b'\x08')
bad=[]
def change(name,raw,offset,value,is_image=False):
    b=bytearray(raw[:-32]);b[offset]=value;bad.append(dict(name=name,hex=seal(b).hex(),image=is_image))
for n,o,v in [('version',8,2),('exists',373,2),('zero_root_ino',229,0),('absent_log_id',382,1),('bad_inner_identity',220,7)]:change(n,intent,o,v)
change('image_version',image,8,2,True);change('image_intent_digest',image,431,7,True)
bad.append(dict(name='short',hex=intent[:-1].hex(),image=False))
assert len(intent)==422 and len(image)==496 and len(fault)==481
out=pathlib.Path(__file__).resolve().parents[6]/'native/node-runtime/internal/boot/testdata/enrollment-v1.json'
s=json.dumps(dict(publicTestDataOnly=True,intent=intent.hex(),image=image.hex(),fault=fault.hex(),invalid=bad),indent=2)+'\n'
if '--write' in sys.argv:out.write_text(s,encoding='utf-8')
assert out.read_text(encoding='utf-8')==s
print(json.dumps(dict(intentBytes=422,imageBytes=496,faultVersion=3,invalid=len(bad),intentSha256=hashlib.sha256(intent).hexdigest())))
