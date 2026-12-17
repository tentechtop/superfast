// Run from the repository root. Only this batch's declared paths are written.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../../..');
const moduleDir = path.join(root, 'native/node-runtime');
const build = path.join(root, '.build/collaboration/node-infra');
fs.mkdirSync(build, { recursive: true });
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const logDir = path.join(__dirname, 'runs', runId);
fs.mkdirSync(logDir, { recursive: true });
const results = [];
function run(name, command, args, options = {}) {
  const env = {...process.env, GOOS:'linux', GOARCH:'amd64', CGO_ENABLED:'0', GOWORK:'off', GOPROXY:'off', GOFLAGS:'-mod=readonly'};
  const r = cp.spawnSync(command, args, {cwd:moduleDir, env, encoding:'utf8', timeout:120000, maxBuffer:8*1024*1024, ...options});
  fs.writeFileSync(path.join(logDir, name+'.stdout.raw'), r.stdout || '');
  fs.writeFileSync(path.join(logDir, name+'.stderr.raw'), r.stderr || '');
  const result = {name, command, args, cwd: options.cwd || moduleDir, exitCode:r.status, error:r.error?.message,
    stdout: path.relative(root,path.join(logDir,name+'.stdout.raw')).replaceAll('\\','/'),
    stderr: path.relative(root,path.join(logDir,name+'.stderr.raw')).replaceAll('\\','/')};
  results.push(result);
  fs.writeFileSync(path.join(logDir,'validation.json'), JSON.stringify({runId, env:{GOOS:env.GOOS,GOARCH:env.GOARCH,CGO_ENABLED:env.CGO_ENABLED,GOWORK:env.GOWORK,GOPROXY:env.GOPROXY,GOFLAGS:env.GOFLAGS},results}, null, 2)+'\n');
  console.log(name+': exit '+r.status);
  if (r.status !== 0) { process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || ''); throw new Error(name+' failed'); }
  return r.stdout;
}
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const goFiles = fs.readdirSync(path.join(moduleDir,'internal/boot')).filter(n=>n.endsWith('.go')).map(n=>'internal/boot/'+n);
const fmt = run('format','gofmt',['-l','host.go','host_linux_test.go','cmd/superfast-node-infra/main.go',...goFiles]);
if (fmt.trim()) throw new Error('gofmt changes required: '+fmt);
run('linux-vet','go',['vet','./...']);
run('verify-cached-dependencies','go',['mod','verify']);
run('linux-build-boot-tests','go',['test','-c','-o',path.join(build,'boot.test'),'./internal/boot']);
run('linux-build-host-tests','go',['test','-c','-o',path.join(build,'host.test'),'.']);
run('linux-build-cli','go',['build','-trimpath','-o',path.join(build,'superfast-node-infra'),'./cmd/superfast-node-infra']);
run('linux-build-metadata','go',['version','-m',path.join(build,'superfast-node-infra')]);
const linuxDir = run('linux-workspace','wsl',['-d','Ubuntu-22.04','--','mktemp','-d','/tmp/superfast-node-infra-20261015-XXXXXX']).trim();
if (!/^\/tmp\/superfast-node-infra-20261015-[A-Za-z0-9]+$/.test(linuxDir)) throw new Error('unexpected Linux directory');
const linuxBuild = '/mnt/'+build[0].toLowerCase()+build.slice(2).replaceAll('\\','/');
run('linux-stage','wsl',['-d','Ubuntu-22.04','--','sh','-c',`cp '${linuxBuild}/boot.test' '${linuxBuild}/host.test' '${linuxBuild}/superfast-node-infra' '${linuxDir}/' && chmod 700 '${linuxDir}/boot.test' '${linuxDir}/host.test' '${linuxDir}/superfast-node-infra'`]);
const linuxModule = '/mnt/'+moduleDir[0].toLowerCase()+moduleDir.slice(2).replaceAll('\\','/');
run('linux-environment','wsl',['-d','Ubuntu-22.04','--','sh','-c',`id && uname -srm && stat -f -c '%T' '${linuxDir}'`]);
run('linux-boot-consumer','wsl',['-d','Ubuntu-22.04','--','sh','-c',`cd '${linuxModule}/internal/boot' && '${linuxDir}/boot.test' -test.v -test.timeout=60s`]);
run('linux-host-consumer','wsl',['-d','Ubuntu-22.04','--',linuxDir+'/host.test','-test.v','-test.timeout=60s']);
const processTest = '/mnt/'+path.join(__dirname,'process_test.py')[0].toLowerCase()+path.join(__dirname,'process_test.py').slice(2).replaceAll('\\','/');
run('linux-cli-process-recovery','wsl',['-d','Ubuntu-22.04','--','python3',processTest,linuxDir+'/superfast-node-infra',linuxDir]);
const binaries = ['boot.test','host.test','superfast-node-infra'].map(n=>{const b=fs.readFileSync(path.join(build,n));return {path:'.build/collaboration/node-infra/'+n,bytes:b.length,sha256:hash(b)};});
fs.writeFileSync(path.join(logDir,'artifacts.json'),JSON.stringify({linuxDir,binaries},null,2)+'\n');
fs.writeFileSync(path.join(__dirname,'latest-validation.json'),JSON.stringify({runId,validation:path.relative(root,path.join(logDir,'validation.json')).replaceAll('\\','/'),artifacts:path.relative(root,path.join(logDir,'artifacts.json')).replaceAll('\\','/'),linuxDir},null,2)+'\n');
