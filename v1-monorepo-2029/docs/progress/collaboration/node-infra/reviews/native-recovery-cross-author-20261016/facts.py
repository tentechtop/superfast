"""Independent public facts only: stdlib PBKDF2/HMAC, SEC2 affine math,
Keccak-f reference rounds. Does not import author reference or read C results."""
import hashlib,hmac,json,pathlib,urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[6]
HERE=pathlib.Path(__file__).resolve().parent
public=HERE/'public-sources';public.mkdir(exist_ok=True)
url='https://raw.githubusercontent.com/trezor/python-mnemonic/master/vectors.json'
target=public/'trezor-vectors.json'
if not target.exists():target.write_bytes(urllib.request.urlopen(url,timeout=30).read())
vector=json.loads(target.read_text(encoding='utf-8'))['english'][0]
assert vector[0]=='00'*16 and vector[1]==' '.join(['abandon']*11+['about'])
mnemonic=vector[1].encode();official=bytes.fromhex(vector[2])
assert hashlib.pbkdf2_hmac('sha512',mnemonic,b'mnemonicTREZOR',2048,64)==official
unicode_file=ROOT/'.build/native-recovery-full-2026-10-16/deps/NormalizationTest-15.0.0.txt'
unicode_raw=unicode_file.read_bytes();assert hashlib.sha256(unicode_raw).hexdigest()=='fb9ac8cc154a80cad6caac9897af55a4e75176af6f4e2bb6edc2bf8b1d57f326'
line=next(l for l in unicode_raw.decode().splitlines() if l.startswith('1E030;'))
assert line.split(';')[4]=='0430'
(public/'unicode15-selected-line.txt').write_text(line+'\n',encoding='utf-8')
P=2**256-2**32-977;N=int('fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141',16)
G=(int('79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',16),int('483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8',16))
def add(a,b):
    if a is None:return b
    if b is None:return a
    x,y=a;u,v=b
    if x==u and (y+v)%P==0:return None
    slope=((3*x*x)*pow(2*y,P-2,P) if a==b else (v-y)*pow(u-x,P-2,P))%P
    w=(slope*slope-x-u)%P
    return w,(slope*(x-w)-y)%P
def mul(k):
    a=None;b=G
    while k:
        if k&1:a=add(a,b)
        b=add(b,b);k>>=1
    return a
assert mul(1)==G and mul(N) is None
RC=[0x1,0x8082,0x800000000000808a,0x8000000080008000,0x808b,0x80000001,0x8000000080008081,0x8000000000008009,0x8a,0x88,0x80008009,0x8000000a,0x8000808b,0x800000000000008b,0x8000000000008089,0x8000000000008003,0x8000000000008002,0x8000000000000080,0x800a,0x800000008000000a,0x8000000080008081,0x8000000000008080,0x80000001,0x8000000080008008]
R=[[0,36,3,41,18],[1,44,10,45,2],[62,6,43,15,61],[28,55,25,21,56],[27,20,39,8,14]];MASK=2**64-1
def rol(x,n):return ((x<<n)|(x>>(64-n)))&MASK if n else x
def keccak256(raw):
    padded=bytearray(raw+b'\x01');padded.extend(bytes((-len(padded))%136));padded[-1]|=0x80;a=[0]*25
    for offset in range(0,len(padded),136):
        for i in range(17):a[i]^=int.from_bytes(padded[offset+i*8:offset+i*8+8],'little')
        for rc in RC:
            c=[a[x]^a[x+5]^a[x+10]^a[x+15]^a[x+20] for x in range(5)];d=[c[(x-1)%5]^rol(c[(x+1)%5],1) for x in range(5)]
            a=[v^d[i%5] for i,v in enumerate(a)];b=[0]*25
            for x in range(5):
                for y in range(5):b[y+5*((2*x+3*y)%5)]=rol(a[x+5*y],R[x][y])
            a=[(b[x+5*y]^((~b[(x+1)%5+5*y])&b[(x+2)%5+5*y]))&MASK for y in range(5) for x in range(5)];a[0]^=rc
    return b''.join(v.to_bytes(8,'little') for v in a)[:32]
assert keccak256(b'').hex()=='c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470'
assert keccak256(b'abc').hex()=='4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45'
def identity(seed,index):
    i=hmac.digest(b'Bitcoin seed',seed,'sha512');k=int.from_bytes(i[:32],'big');chain=i[32:];assert 0<k<N
    for child in [2**31+44,2**31+60,2**31,0,index]:
        x,y=mul(k);key=b'\0'+k.to_bytes(32,'big') if child>=2**31 else bytes([2+(y&1)])+x.to_bytes(32,'big')
        i=hmac.digest(chain,key+child.to_bytes(4,'big'),'sha512');il=int.from_bytes(i[:32],'big');assert il<N;k=(k+il)%N;assert k!=0;chain=i[32:]
    x,y=mul(k);pub=b'\x04'+x.to_bytes(32,'big')+y.to_bytes(32,'big');return pub,keccak256(pub[1:])[-20:]
cases=[]
for name,raw,norm,index in [('official-trezor','TREZOR','TREZOR',13),('unicode15-1e030',chr(0x1e030),chr(0x430),13),('explicit-cgj','A\u034f\u030a','A\u034f\u030a',13),('31-nonstarters','a'+'\u0301'*31,'a'+'\u0301'*31,13),('canonical-reorder','a\u0315\u0300','a\u0300\u0315',13),('exact-high-index-original-spaces','  TREZOR  ','  TREZOR  ',2147483646),('budget-1024','a'*1024,'a'*1024,13)]:
    seed=hashlib.pbkdf2_hmac('sha512',mnemonic,b'mnemonic'+norm.encode(),2048,64);pub,addr=identity(seed,index)
    cases.append(dict(name=name,index=index,passHex=raw.encode().hex(),normalizedPassHex=norm.encode().hex(),seedHex=seed.hex(),publicKeyHex=pub.hex(),addressHex=addr.hex()))
def carr(b):return '{'+','.join('0x%02x'%v for v in b)+'}'
header=['/* Independent public facts, generated before native execution. */','typedef struct {const char *name;unsigned index;const unsigned char *pass;size_t pass_length;unsigned char seed[64],pub[65],address[20];} review_fact;']
for i,c in enumerate(cases):header.append('static const unsigned char pass_%d[]=%s;'%(i,carr(bytes.fromhex(c['passHex']))))
header.append('static const review_fact review_facts[]={')
for i,c in enumerate(cases):header.append('{"%s",%du,pass_%d,%d,%s,%s,%s},'%(c['name'],c['index'],i,len(bytes.fromhex(c['passHex'])),carr(bytes.fromhex(c['seedHex'])),carr(bytes.fromhex(c['publicKeyHex'])),carr(bytes.fromhex(c['addressHex']))))
header.append('};')
(HERE/'public_facts.h').write_text('\n'.join(header)+'\n',encoding='utf-8')
(HERE/'public-facts.json').write_text(json.dumps(dict(publicTestDataOnly=True,expectedNeverReadFromC=True,reference='stdlib PBKDF2/HMAC; independent SEC2 affine ECC and Keccak-f',officialVectorSource=url,sourceSha256=hashlib.sha256(target.read_bytes()).hexdigest(),unicode15Line=line,cases=cases),indent=2)+'\n',encoding='utf-8')
print(json.dumps(dict(result='generated-before-native',cases=len(cases),newExactIndices=[13,2147483646],publicFactsSha256=hashlib.sha256((HERE/'public-facts.json').read_bytes()).hexdigest())))
