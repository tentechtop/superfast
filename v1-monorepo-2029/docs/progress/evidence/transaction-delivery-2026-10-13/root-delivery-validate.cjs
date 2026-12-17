const fs = require('node:fs');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const dir = 'docs/progress/evidence/transaction-delivery-2026-10-13';
const round = process.argv[2];
if (!/^[a-z0-9-]+$/.test(round || '')) throw new Error('round');
const file = dir + '/' + round + '.json';
if (fs.existsSync(file)) throw new Error('evidence exists');
const commands = [];
const lf = p => crypto.createHash('sha256').update(fs.readFileSync(p,'utf8').replaceAll('\r\n','\n')).digest('hex');
const run = (name, args) => {
  const n = commands.length;
  const r = cp.spawnSync(process.execPath, args, {windowsHide:true,timeout:120000,maxBuffer:8*1024*1024});
  const stdout = `${dir}/${round}-${n}-stdout.txt`, stderr = `${dir}/${round}-${n}-stderr.txt`;
  fs.writeFileSync(stdout,r.stdout || Buffer.alloc(0),{flag:'wx'});
  fs.writeFileSync(stderr,r.stderr || Buffer.alloc(0),{flag:'wx'});
  const c = {name,command:process.execPath,args,exitCode:r.status,signal:r.signal,error:r.error?.code ?? null,stdout,stderr};
  commands.push(c);console.log(JSON.stringify(c));
  save();
  return r.status === 0 && !r.error;
};
const sources = ['packages/wallet-ui/src/transactionDelivery.ts','packages/wallet-ui/src/index.ts','tsconfig.shared.json','docs/protocol-freeze/transaction-delivery-candidate.md'];
if(fs.existsSync('tests/wallet-transaction-delivery.test.cjs'))sources.push('tests/wallet-transaction-delivery.test.cjs');
const save = () => fs.writeFileSync(file,JSON.stringify({format:'superfast.transaction-delivery-validation.v1',round,at:new Date().toISOString(),node:process.version,platform:process.platform,commands,sourceBindings:sources.map(path=>({path,sha256LF:lf(path)})),productionAdapterValidated:false,actualAndroid:false,professionalApproval:false},null,2)+'\n');
if(round==='first') {
  if(!run('scoped-format',['node_modules/prettier/bin/prettier.cjs','--write',...sources]))process.exit(1);
  if(!run('workspace-types',['node_modules/typescript/bin/tsc','--noEmit']))process.exit(1);
  if(!run('shared-compile',['node_modules/typescript/bin/tsc','-p','tsconfig.shared.json']))process.exit(1);
} else if(round==='types-revised') {
  if(!run('changed-source-format',['node_modules/prettier/bin/prettier.cjs','--write','packages/wallet-ui/src/transactionDelivery.ts']))process.exit(1);
  if(!run('workspace-types',['node_modules/typescript/bin/tsc','--noEmit']))process.exit(1);
  if(!run('shared-compile',['node_modules/typescript/bin/tsc','-p','tsconfig.shared.json']))process.exit(1);
} else if(round==='compile-final'||round==='compile-bounded') {
  if(!run('changed-scope-format',['node_modules/prettier/bin/prettier.cjs','--write',...sources]))process.exit(1);
  if(!run('workspace-types',['node_modules/typescript/bin/tsc','--noEmit']))process.exit(1);
  if(!run('shared-compile',['node_modules/typescript/bin/tsc','-p','tsconfig.shared.json']))process.exit(1);
} else if(round==='quality') {
  if(!run('current-source-format-check',['node_modules/prettier/bin/prettier.cjs','--check',...sources]))process.exit(1);
  if(!run('changed-scope-eslint',['node_modules/eslint/bin/eslint.js','packages/wallet-ui/src/transactionDelivery.ts','packages/wallet-ui/src/index.ts']))process.exit(1);
} else if(round==='tests') {
  if(!run('scoped-format',['node_modules/prettier/bin/prettier.cjs','--write',...sources]))process.exit(1);
  if(!run('scoped-eslint',['node_modules/eslint/bin/eslint.js','packages/wallet-ui/src/transactionDelivery.ts']))process.exit(1);
  if(!run('new-delivery-tests',['--test','tests/wallet-transaction-delivery.test.cjs']))process.exit(1);
} else throw new Error('unsupported round');
