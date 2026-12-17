const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(file, mocks = {}, globals = {}) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(js, { exports, require: p => mocks[p] || require(p), URL, ...globals });
  return exports;
}
const { allowSuperfastIPC } = load('src/isomorphic/superfast-ipc.ts');
const { isUpstreamService } = load('src/isomorphic/superfast-network.ts');
const base = { channel: '__internal_rpc:rabbyx-rpc:query', url: 'superfast-internal://local/index.html', mainFrame: true, dapp: false, background: false };
test('local product UI and registered extensions can use the bridge', () => {
  assert.equal(allowSuperfastIPC(base), true);
  for (const extensionKind of ['shell', 'wallet']) assert.equal(allowSuperfastIPC({ ...base, url: `chrome-extension://${'a'.repeat(32)}/index.html`, extensionKind }), true);
});
test('DApp, unknown extension, frame, empty origin and lookalike local host are denied', () => {
  for (const extra of [{dapp:true},{mainFrame:false},{url:''},{url:'https://example.com'}, {url:'superfast-internal://local.attacker/index.html'}, {url:`chrome-extension://${'b'.repeat(32)}/index.html`}, {url:'superfast-internal://x@local/'}, {url:'superfast-internal://local:12/'}]) {
    assert.equal(allowSuperfastIPC({...base,...extra}), false);
  }
});
test('background RPC responses cannot be spoofed by the shell or product UI', () => {
  const channel = 'rabbyx-rpc-respond';
  assert.equal(allowSuperfastIPC({...base,channel}),false);
  const wallet = {...base,channel,url:`chrome-extension://${'a'.repeat(32)}/background.html`,extensionKind:'wallet',background:true};
  assert.equal(allowSuperfastIPC(wallet),true);
  assert.equal(allowSuperfastIPC({...wallet,background:false}),false);
  assert.equal(allowSuperfastIPC({...wallet,extensionKind:'shell'}),false);
});
test('only four named outer channels are public, never arbitrary prefix matches', () => {
  assert.equal(allowSuperfastIPC({...base,url:'https://dapp.example',dapp:true,channel:'__outer_rpc:check-if-requestable'}),true);
  assert.equal(allowSuperfastIPC({...base,url:'https://dapp.example',dapp:true,channel:'__outer_rpc:walletController.exportPrivateKey'}),false);
});
test('analytics and update domains are blocked, public API and user RPC preserved', () => {
  for (const url of ['https://matomo.debank.com./x','https://x.sentry.io/api','https://download.rabby.io/a','https://google-analytics.com']) assert.equal(isUpstreamService(url),true);
  for (const url of ['https://api.rabby.io/v1/user/token_list','https://api.debank.com','http://127.0.0.1:8545','https://matomo.debank.com.example.org']) assert.equal(isUpstreamService(url),false);
});
test('startup probes boot state but never initializes or unlocks a keyring', async () => {
  const calls=[];
  const locks=load('src/main/streams/rabbyIpcQuery/lockWallet.ts', {
    '@/isomorphic/wallet/lock':{PasswordStatus:{Custom:'custom'}}, './_base':{rabbyxQuery:async(method,args)=>{calls.push([method,args]);return false;}},
  });
  await locks.tryAutoUnlockRabbyX();
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[['walletController.isBooted',[]]]);
  assert.match((await locks.cancelCustomPassword('unused')).error,/disabled/);
});
test('new explicit data directory is isolated; unknown nonempty data is refused', () => {
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'superfast-desktop-policy-'));
  try {
    const directory=path.join(temp,'new'); const paths={};
    const run=dir=>load('src/main/superfast/bootstrap.ts', {electron:{app:{isPackaged:false,getAppPath:()=>root,setName(){},setAppUserModelId(){},setPath:(k,v)=>paths[k]=v}}}, {process:{argv:['node',`--superfast-data-dir=${dir}`]}});
    run(directory); assert.equal(paths.userData,fs.realpathSync(directory));
    assert.ok(fs.existsSync(path.join(directory,'superfast-desktop-owner.json')));
    run(directory);
    const other=path.join(temp,'existing'); fs.mkdirSync(other); fs.writeFileSync(path.join(other,'unrelated'),'preserve');
    assert.throws(()=>run(other)); assert.equal(fs.readFileSync(path.join(other,'unrelated'),'utf8'),'preserve');
    assert.throws(()=>run('relative'));
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
});
