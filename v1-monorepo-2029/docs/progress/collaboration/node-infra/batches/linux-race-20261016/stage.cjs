const fs=require('fs'),path=require('path'),crypto=require('crypto'),cp=require('child_process');
const base='docs/progress/collaboration/node-infra/batches/linux-race-20261016',build='.build/collaboration/node-infra/linux-race-20261016';
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const env={...process.env,GOTOOLCHAIN:'local',GOWORK:'off',GOPROXY:'off',GOSUMDB:'off',GOFLAGS:'-mod=readonly',GOCACHE:path.resolve(build+'/windows-metadata-cache')};
const commands=[];
function run(name,prog,args,options={}){const r=cp.spawnSync(prog,args,{env,encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024,...options});for(const k of ['stdout','stderr'])fs.writeFileSync(base+'/'+name+'.'+k+'.raw.txt',r[k]??'');commands.push({name,prog,args,cwd:options.cwd??process.cwd(),exitCode:r.status});fs.writeFileSync(base+'/staging-commands.json',JSON.stringify(commands,null,2)+'\n');if(r.status!==0)throw Error(name+': '+(r.stderr??''));return r.stdout;}
const localDirs=['native/node-runtime','native/node-storage','superfas-node','tests/protocol/account-signed-journal-candidate','tests/protocol/account-execution-candidate','tests/protocol/account-proof-candidate'];
const source=[];function copyTree(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=dir+'/'+e.name;if(e.isDirectory()){if(!['.git','node_modules','.build'].includes(e.name))copyTree(p);}else{const dest=build+'/source/'+p;fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(p,dest);source.push({path:p,staged:dest,bytes:fs.statSync(p).size,rawSha256:sha(p)});}}}
for(const p of localDirs)copyTree(p);
for(const p of ['tests/vectors/transactions/signed-journal-v0.1.json']){const dest=build+'/source/'+p;fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(p,dest);source.push({path:p,staged:dest,bytes:fs.statSync(p).size,rawSha256:sha(p)});}
const modules=new Map();for(const [i,dir]of ['native/node-storage','native/node-runtime','tests/protocol/account-signed-journal-candidate'].entries()){
 const text=run('modules-'+i,'F:/DependencyLibrary/golang/bin/go.exe',['list','-m','-json','all'],{cwd:path.resolve(dir)});
 // go list emits one JSON object per module, with each boundary at column zero.
 for(const item of text.trim().split(/\r?\n(?=\{)/).map(JSON.parse))if(item.Version&&!item.Replace)modules.set(item.Path+'@'+item.Version,item);
}
const cacheRoot='F:/DependencyLibrary/golang/workspace/pkg/mod/cache/download',cache=[],missing=[];
for(const m of modules.values()){
 const escaped=m.Path.replace(/[A-Z]/g,x=>'!'+x.toLowerCase()),stem=escaped+'/@v/'+m.Version;
 for(const ext of ['mod','info','ziphash','zip']){const rel=stem+'.'+ext,from=cacheRoot+'/'+rel,dest=build+'/module-cache/cache/download/'+rel;
  if(!fs.existsSync(from)){missing.push({module:m.Path,version:m.Version,extension:ext});continue;}
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(from,dest);cache.push({module:m.Path,version:m.Version,path:from,staged:dest,relative:rel,bytes:fs.statSync(from).size,rawSha256:sha(from)});
 }
}
fs.writeFileSync(base+'/source-manifest.before.json',JSON.stringify({at:new Date().toISOString(),source,modules:[...modules.values()].map(m=>({path:m.Path,version:m.Version,sum:m.Sum,goModSum:m.GoModSum})),cachedFiles:cache,missing},null,2)+'\n');
console.log(JSON.stringify({source:source.length,modules:modules.size,cachedFiles:cache.length,missing:missing.length,cacheBytes:cache.reduce((s,x)=>s+x.bytes,0)}));
