import hashlib,json,pathlib,sys
base=pathlib.Path(sys.argv[1]); wd=pathlib.Path(sys.argv[2]); dec=json.JSONDecoder()
def digest(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
    return h.hexdigest()
def objects(s):
    i=0
    while i<len(s):
        while i<len(s) and s[i].isspace():i+=1
        if i==len(s):break
        obj,i=dec.raw_decode(s,i);yield obj
files={}; packages=[]; unavailable=[];modules={}
for consumer in ['storage','boot','signedjournal']:
    for p in objects((base/('dependencies-race-'+consumer+'.stdout.raw.txt')).read_text(encoding='utf8')):
        packages.append({'consumer':consumer,'importPath':p['ImportPath'],'dir':p.get('Dir'),'standard':p.get('Standard',False),'module':p.get('Module')})
        m=p.get('Module')
        if m and not m.get('Main'):modules[m['Path']+'@'+m.get('Version','')]=m
        for field in ['GoFiles','CgoFiles','CFiles','CXXFiles','HFiles','SFiles','SysoFiles','EmbedFiles','TestGoFiles','XTestGoFiles','TestEmbedFiles','XTestEmbedFiles']:
            for name in p.get(field,[]):
                f=pathlib.Path(name)
                if not f.is_absolute():f=pathlib.Path(p.get('Dir',''))/f
                if not f.is_file():unavailable.append({'consumer':consumer,'package':p['ImportPath'],'field':field,'path':str(f)});continue
                key=str(f)
                if key not in files:files[key]={'path':key,'bytes':f.stat().st_size,'sha256':digest(f),'consumers':[],'fields':[]}
                if consumer not in files[key]['consumers']:files[key]['consumers'].append(consumer)
                if field not in files[key]['fields']:files[key]['fields'].append(field)
licenses={}
for root in [wd/'tools/go',wd/'tools/zig-x86_64-linux-0.14.1']+[pathlib.Path(m['Dir']) for m in modules.values() if m.get('Dir')]:
    # Tool distributions preserve all bundled license files; modules need their root notices.
    candidates=root.rglob('*') if str(root).startswith(str(wd/'tools')) else root.glob('*')
    for p in candidates:
        if p.is_file() and any(x in p.name.lower() for x in ['license','copying','copyright']):licenses[str(p)]={'path':str(p),'bytes':p.stat().st_size,'sha256':digest(p)}
tools=[]
for rel in ['tools/go/bin/go','tools/go/pkg/tool/linux_amd64/compile','tools/go/pkg/tool/linux_amd64/link','tools/go/pkg/tool/linux_amd64/cgo','tools/go/pkg/tool/linux_amd64/asm','tools/zig-x86_64-linux-0.14.1/zig']:
    p=wd/rel;tools.append({'path':str(p),'bytes':p.stat().st_size,'sha256':digest(p)})
out={'selection':'go list -deps -test -race -json; includes compiled tests, not an assertion all tests ran','files':sorted(files.values(),key=lambda x:x['path']),'packages':packages,'modules':list(modules.values()),'unavailableGeneratedFiles':unavailable,'licenses':list(licenses.values()),'toolExecutables':tools}
(base/'instrumented-dependency-manifest.json').write_text(json.dumps(out,indent=2)+'\n',encoding='utf8')
print(json.dumps({'packages':len(packages),'files':len(files),'modules':len(modules),'licenses':len(licenses),'unavailableGeneratedFiles':len(unavailable),'tools':len(tools)}))
