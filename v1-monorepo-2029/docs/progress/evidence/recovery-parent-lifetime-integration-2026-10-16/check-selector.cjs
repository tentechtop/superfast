const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir=__dirname,script='scripts/check-node-infra.mjs',before=fs.readFileSync(dir+'/check-node-infra.mjs.before','utf8'),after=fs.readFileSync(script,'utf8');
const oldBranch='RecoverySessionCopiesSnapshotAndClose$)',newBranch='RecoverySessionCopiesSnapshotAndClose$|RecoveryParentLifetime$)';
if(before.split(oldBranch).length!==2||after!==before.replace(oldBranch,newBranch))throw Error('unexpected selector/other script change');
function selector(source){const begin=source.indexOf("name: 'recovery-affected-tests'"),end=source.indexOf("name: 'host-affected-tests'",begin);const found=source.slice(begin,end).match(/'(\^Test\([^'\n]+\))'/);if(!found)throw Error('selector not found');return found[1];}
const old=selector(before),next=selector(after),oldRegex=new RegExp(old),nextRegex=new RegExp(next),names=[];
const base='native/node-runtime/internal/recovery';
for(const file of fs.readdirSync(base).filter(n=>n.endsWith('_test.go')))for(const match of fs.readFileSync(path.join(base,file),'utf8').matchAll(/^func (Test[A-Za-z0-9_]+)\(/gm))names.push(match[1]);
const added=names.filter(n=>!oldRegex.test(n)&&nextRegex.test(n)),removed=names.filter(n=>oldRegex.test(n)&&!nextRegex.test(n));
if(added.join()!=='TestRecoveryParentLifetime'||removed.length)throw Error('selection drift');
const negative=['TestRecoveryParentLifetimeExtra','TestRecoveryParentLifetimeSuffix','OtherTestRecoveryParentLifetime','TestRecoveryParentLifetim'].map(name=>({name,selected:nextRegex.test(name)}));
if(negative.some(n=>n.selected))throw Error('new branch not exact');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const result={at:new Date().toISOString(),kind:'static JavaScript regex/name metadata only,no Go/runtime suite executed',script:{path:script,sha256:sha(script)},preimage:{path:dir+'/check-node-infra.mjs.before',sha256:sha(dir+'/check-node-infra.mjs.before')},oldSelector:old,newSelector:next,onlyStringLiteralReplaced:true,allOtherBranchesFlagsAndCommandsByteIdentical:true,observedRecoveryTopLevelTestNames:names.length,added,removed,negative,oldSelected:names.filter(n=>oldRegex.test(n)),newSelected:names.filter(n=>nextRegex.test(n)),GoCommandsExecuted:0,rootSuiteExecuted:false,remoteCI:'not_run'};
fs.writeFileSync(dir+'/selector-static-result.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({onlyExactAdded:added,removed,otherFlags:'unchanged',negativeCases:negative.length,GoExecutions:0}));
