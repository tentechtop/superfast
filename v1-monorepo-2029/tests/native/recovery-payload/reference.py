"""Public struct-based payload facts; no wallet secrets or C-derived expectations."""
import hashlib
import json
from pathlib import Path
import struct
import sys

root = Path(__file__).resolve().parents[3]
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
descriptor = (root / 'native/wallet-custody/payload/profile-v1.txt').read_bytes().replace(b'\r\n', b'\n')
digest = hashlib.sha256(descriptor).digest()
assert digest.hex() == '40c160aa12946d15aabc2fb8c0eb11f049c494fda3f9317b875573f8e2c6e68e'
cases = []
for n, phrase, index in [(16,b'',0),(20,b'PUBLIC ONLY',1),(24,'\u00e9'.encode(),7),
                         (28,'e\u0301'.encode(),2147483647),(32,b'x'*1024,19),
                         (16,('a'+'\u0301'*31).encode(),3),(32,'\U0001f310'.encode(),4)]:
    entropy = bytes(range(n))
    payload = b'SFRECOV1' + struct.pack('<H',1) + digest + struct.pack('<IB',index,n) + entropy + struct.pack('<H',len(phrase)) + phrase
    assert len(payload) == 49+n+len(phrase)
    cases.append(dict(index=index,entropy=entropy.hex(),passphrase=phrase.hex(),payload=payload.hex()))
def array(name, raw):
    return 'static const uint8_t '+name+'[] = {'+(','.join(str(b) for b in raw) if raw else '0')+'};\n'
header = '/* Public synthetic facts generated independently with Python struct. */\n'
for i,c in enumerate(cases):
    for field in ['entropy','passphrase','payload']:
        header += array(field+str(i), bytes.fromhex(c[field]))
header += 'static const fixture fixtures[] = {\n'
for i,c in enumerate(cases):
    header += '{'+str(c['index'])+',entropy'+str(i)+','+str(len(bytes.fromhex(c['entropy'])))+',passphrase'+str(i)+','+str(len(bytes.fromhex(c['passphrase'])))+',payload'+str(i)+','+str(len(bytes.fromhex(c['payload'])))+'},\n'
header += '};\n'
(out/'recovery_payload_vectors.h').write_text(header,encoding='utf-8')
(out/'public-vectors.json').write_text(json.dumps(dict(profileDigest=digest.hex(),cases=cases),indent=2)+'\n',encoding='utf-8')
print(json.dumps(dict(publicCases=len(cases),profileDigest=digest.hex(),maxBytes=max(len(bytes.fromhex(c['payload'])) for c in cases))))
