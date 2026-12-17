"""Metadata only: hash files selected by the recorded instrumented Go build graph."""
import hashlib,json,pathlib,sys
raw=pathlib.Path(sys.argv[1]);out=pathlib.Path(sys.argv[2]);decoder=json.JSONDecoder()
text=raw.read_text(encoding='utf8');pos=0;packages=[];files={};modules={}
while pos<len(text):
    while pos<len(text) and text[pos].isspace():pos+=1
    if pos==len(text):break
    package,pos=decoder.raw_decode(text,pos)
    packages.append({'importPath':package['ImportPath'],'dir':package.get('Dir'),'module':package.get('Module'),'standard':package.get('Standard',False)})
    module=package.get('Module')
    if module:modules[module['Path']+'@'+module.get('Version','')]=module
    for field in ['GoFiles','CgoFiles','CFiles','CXXFiles','HFiles','SFiles','SysoFiles','EmbedFiles','TestGoFiles','XTestGoFiles','TestEmbedFiles','XTestEmbedFiles']:
        for name in package.get(field,[]):
            p=pathlib.Path(name)
            if not p.is_absolute():p=pathlib.Path(package['Dir'])/p
            if not p.is_file():raise RuntimeError('Selected source missing: '+str(p))
            if str(p) not in files:
                files[str(p)]={'path':str(p),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'fields':[]}
            if field not in files[str(p)]['fields']:files[str(p)]['fields'].append(field)
data={'scope':'Recorded go list -deps -test -race selection; includes compiled old tests, only named new selector executed','packages':packages,'modules':list(modules.values()),'files':sorted(files.values(),key=lambda r:r['path'])}
out.write_text(json.dumps(data,indent=2)+'\n',encoding='utf8')
print(json.dumps({'packages':len(packages),'modules':len(modules),'files':len(files)}))
