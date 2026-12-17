import hashlib, json, pathlib, tarfile, urllib.request, time
root=pathlib.Path.cwd()
out=root/'docs/progress/evidence/native-signature-provider-2026-10-13'
out.mkdir(parents=True,exist_ok=True)
cache=root/'.build/native-signature-provider'
cache.mkdir(parents=True,exist_ok=True)
record={'startedAtUtc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'result':'failed','provider':'bitcoin-core/secp256k1','tag':'v0.8.0','attempts':[],'signatureVerifiedLocally':False,'productionApproval':False}
def get(label,url):
    for route in ['direct','existing_proxy_7897']:
        proxies={} if route=='direct' else {'http':'http://127.0.0.1:7897','https':'http://127.0.0.1:7897'}
        opener=urllib.request.build_opener(urllib.request.ProxyHandler(proxies))
        req=urllib.request.Request(url,headers={'User-Agent':'Superfast-public-provider-review','Accept':'application/vnd.github+json'})
        attempt={'label':label,'url':url,'route':route,'tlsCertificateValidation':True}
        try:
            with opener.open(req,timeout=30) as r:
                b=r.read(8_000_001);attempt.update({'status':r.status,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'finalUrl':r.url})
            if len(b)>8_000_000:raise ValueError('DOWNLOAD_LIMIT')
            name=f'{label}.{route}.body'
            with (out/name).open('xb') as f:f.write(b)
            attempt['bodyPath']=str((out/name).relative_to(root)).replace('\\','/')
            record['attempts'].append(attempt)
            return b
        except Exception as e:
            attempt.update({'errorType':type(e).__name__,'error':str(e)[:600]});record['attempts'].append(attempt)
    raise RuntimeError('Both TLS routes failed: '+label)
try:
    ref=json.loads(get('tag-ref','https://api.github.com/repos/bitcoin-core/secp256k1/git/ref/tags/v0.8.0'))
    obj=ref['object']
    if obj['type']=='tag':
        tag=json.loads(get('tag-object','https://api.github.com/repos/bitcoin-core/secp256k1/git/tags/'+obj['sha']))
        record['tagObjectSHA']=obj['sha'];record['upstreamTagVerificationObservation']=tag.get('verification',{})
        obj=tag['object']
    assert obj['type']=='commit'
    sha=obj['sha'];assert len(sha)==40 and all(c in '0123456789abcdef' for c in sha)
    record['commitSHA']=sha
    b=get('source-archive','https://codeload.github.com/bitcoin-core/secp256k1/tar.gz/'+sha)
    archive=cache/'source.tar.gz'
    with archive.open('xb') as f:f.write(b)
    with tarfile.open(archive,'r:gz') as t:
        members=t.getmembers()
        assert len(members)<2000 and sum(m.size for m in members)<25_000_000
        for m in members:
            assert m.isfile() or m.isdir(),m.name
            target=(cache/m.name).resolve();assert target.is_relative_to(cache.resolve()),m.name
        t.extractall(cache,filter='data')
    record['archive']={'path':str(archive.relative_to(root)).replace('\\','/'),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
    record['sourceDirectory']=str((cache/('secp256k1-'+sha)).relative_to(root)).replace('\\','/')
    record['sourceFiles']=[{'path':str(p.relative_to(root)).replace('\\','/'),'bytes':p.stat().st_size,'rawSha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted((cache/('secp256k1-'+sha)).rglob('*')) if p.is_file()]
    record['result']='passed'
except Exception as e:
    record['errorType']=type(e).__name__;record['error']=str(e)[:1200]
record['finishedAtUtc']=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())
with (out/'provider-acquisition.json').open('x',encoding='utf-8') as f:json.dump(record,f,indent=2);f.write('\n')
print(json.dumps({k:record.get(k) for k in ['result','tag','commitSHA','sourceDirectory','error']}))
raise SystemExit(0 if record['result']=='passed' else 1)
