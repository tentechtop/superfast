const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const dir=__dirname,root=process.cwd(),sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
if(fs.existsSync(dir+'/audit-before.command.json'))throw Error('initial audit already attempted');
for(const p of ['package.json','package-lock.json'])fs.copyFileSync(p,dir+'/'+p+'.before',fs.constants.COPYFILE_EXCL);
const npmCli=path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
if(!fs.existsSync(npmCli))throw Error('existing npm CLI not found;no install attempted');
const args=[npmCli,'audit','--json','--registry=https://registry.npmjs.org','--fetch-timeout=15000','--fetch-retries=0','--cache='+path.join(root,'.build/dependency-security-remediation-2026-10-16/npm-cache')];
const at=new Date().toISOString();
fs.writeFileSync(dir+'/audit-before.command.json',JSON.stringify({startedAt:at,program:process.execPath,args,cwd:root,timeoutMs:45000,retries:0,lifecycleScripts:false,baseline:[{path:'package.json',sha256:sha('package.json')},{path:'package-lock.json',sha256:sha('package-lock.json')}]},null,2)+'\n');
const r=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',windowsHide:true,timeout:45000,maxBuffer:32*1024*1024});
fs.writeFileSync(dir+'/audit-before.stdout.json',r.stdout||'');fs.writeFileSync(dir+'/audit-before.stderr.txt',r.stderr||'');
let audit;try{audit=JSON.parse(r.stdout);}catch{}
fs.writeFileSync(dir+'/audit-before.result.json',JSON.stringify({startedAt:at,finishedAt:new Date().toISOString(),exitCode:r.status,signal:r.signal,error:r.error?{code:r.error.code,message:r.error.message}:null,parsed:!!audit,vulnerabilityMetadata:audit?.metadata,vulnerablePackages:audit?.vulnerabilities?Object.keys(audit.vulnerabilities):null,networkError:audit?.error||null},null,2)+'\n');
console.log(JSON.stringify({exitCode:r.status,error:r.error?.code,metadata:audit?.metadata,vulnerablePackages:audit?.vulnerabilities?Object.keys(audit.vulnerabilities):null,networkError:audit?.error||null}));
if(r.error||!audit)process.exit(2);
