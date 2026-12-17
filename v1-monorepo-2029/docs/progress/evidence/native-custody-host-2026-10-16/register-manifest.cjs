const fs=require('node:fs'),crypto=require('node:crypto');
const dir='docs/progress/evidence/native-custody-host-2026-10-16',file='docs/protocol-freeze/manifest.json';
const m=JSON.parse(fs.readFileSync(file,'utf8')),before=JSON.parse(fs.readFileSync(dir+'/manifest-before.json','utf8'));
if(m.candidateVersion!=='0.61.1'||JSON.stringify(m)!==JSON.stringify(before))throw Error('manifest drift');
const hash=s=>crypto.createHash('sha256').update(s.replace(/\r\n?/g,'\n')).digest('hex');
const aead='native/wallet-custody/android/src/main/java/com/superfast/walletcustody/';
const revisions=[];
for(const name of ['VaultAeadOperation.java','AndroidVaultAead.java']){
 const path=aead+name,entry=m.domains.flatMap(d=>d.artifacts).find(s=>s.path===path);
 let old=fs.readFileSync(path,'utf8').replace(/\r\n?/g,'\n');
 if(name==='VaultAeadOperation.java')old=old.replace(/  \/\*\* Custody host must authenticate[\s\S]*?(?=  synchronized byte\[\] complete\()/,'');
 else old=old.replace(/\n\n  byte\[\] completeBound\([\s\S]*?(?=\n}\n)/,'');
 if(hash(old)!==entry.sha256)throw Error('preimage mismatch '+name);
 const preimage=dir+'/'+name+'.before.lf.snapshot';fs.writeFileSync(preimage,old);
 revisions.push({before:{...entry},preimage,preimageKind:'reconstructed LF verified against registered hash, not original raw',afterVersion:'0.2.0'});
 entry.version='0.2.0';entry.sha256=hash(fs.readFileSync(path,'utf8'));
}
const newPaths=['native/wallet-custody/host/CMakeLists.txt','native/wallet-custody/host/custody_host.c',
 'native/wallet-custody/host/custody_host.h','native/wallet-custody/host/custody_directory.c',
 'native/wallet-custody/host/custody_directory.h',
 'native/wallet-custody/android/jni/custody_host_jni.c',aead+'NativeVaultHost.java',
 'tests/native/custody-host/fixtures.mjs','tests/native/custody-host/public_gcm_config.h',
 'tests/native/custody-host/public_gcm.c','tests/native/custody-host/host_test.c',
 'tests/native/custody-host/VaultBoundHostPublicTest.java','docs/protocol-freeze/native-custody-host-candidate.md'];
const all=m.domains.flatMap(d=>d.artifacts),f8=m.domains.find(d=>d.id==='F8');
for(const path of newPaths){if(all.some(x=>x.path===path))throw Error('existing artifact');f8.artifacts.push({path,version:'0.1.0',status:'draft',sha256:hash(fs.readFileSync(path,'utf8'))});}
const changed=new Set(revisions.map(r=>r.before.path));let preserved=0;
for(const old of before.domains.flatMap(d=>d.artifacts)){if(changed.has(old.path))continue;const now=m.domains.flatMap(d=>d.artifacts).find(x=>x.path===old.path);if(JSON.stringify(old)!==JSON.stringify(now))throw Error('unrelated artifact change');preserved++;}
m.candidateVersion='0.62.0';m.updatedAt=new Date().toISOString();fs.writeFileSync(file,JSON.stringify(m,null,2)+'\n');
fs.writeFileSync(dir+'/manifest-revisions.json',JSON.stringify({before:'0.61.1',after:m.candidateVersion,revisions,newPaths,preserved,total:506,status:'draft',softwareVersion:'0.0.1'},null,2)+'\n');
console.log(JSON.stringify({revisions:revisions.length,new:newPaths.length,preserved,total:506}));
