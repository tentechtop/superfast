// Reviewer file-only association: no provider or candidate code is executed.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),folder='docs/progress/evidence/native-signature-provider-2026-10-13';
const read=p=>fs.readFileSync(path.join(root,p));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const acquisition=JSON.parse(read(`${folder}/provider-acquisition.json`));
assert.equal(acquisition.result,'passed');assert.equal(acquisition.provider,'bitcoin-core/secp256k1');assert.equal(acquisition.tag,'v0.8.0');assert.equal(acquisition.commitSHA,'6e2c8bc4ecdc6e71dbe7a368f360d8d453ce435d');
assert.equal(acquisition.signatureVerifiedLocally,false);assert.equal(acquisition.productionApproval,false);
for(const attempt of acquisition.attempts){const body=read(attempt.bodyPath);assert.equal(body.length,attempt.bytes);assert.equal(hash(body),attempt.sha256);assert.equal(attempt.status,200);assert.equal(attempt.tlsCertificateValidation,true);assert.equal(attempt.finalUrl,attempt.url);}
const ref=JSON.parse(read(`${folder}/tag-ref.direct.body`)),tag=JSON.parse(read(`${folder}/tag-object.direct.body`));
assert.equal(ref.ref,'refs/tags/v0.8.0');assert.equal(ref.object.type,'tag');assert.equal(ref.object.sha,acquisition.tagObjectSHA);assert.equal(tag.sha,ref.object.sha);assert.equal(tag.tag,acquisition.tag);assert.equal(tag.object.type,'commit');assert.equal(tag.object.sha,acquisition.commitSHA);assert.deepEqual(tag.verification,acquisition.upstreamTagVerificationObservation);
const archive=read(acquisition.archive.path);assert.equal(archive.length,acquisition.archive.bytes);assert.equal(hash(archive),acquisition.archive.sha256);assert.deepEqual(archive,read(`${folder}/source-archive.direct.body`));
const tar=zlib.gunzipSync(archive),members=new Map();
const text=b=>b.toString('utf8').replace(/\0.*$/s,'');
let offset=0,longName=null,paxName=null,headers=0;const globalMetadata=[];
while(offset+512<=tar.length){const header=tar.subarray(offset,offset+512);if(header.every(b=>b===0))break;headers++;
 const stored=parseInt(text(header.subarray(148,156)).trim(),8);let checksum=0;for(let i=0;i<512;i++)checksum+=i>=148&&i<156?32:header[i];assert.equal(stored,checksum);
 const size=parseInt(text(header.subarray(124,136)).trim()||'0',8);assert(Number.isSafeInteger(size)&&size>=0);const body=tar.subarray(offset+512,offset+512+size);assert.equal(body.length,size);
 let name=text(header.subarray(0,100)),prefix=text(header.subarray(345,500));if(prefix)name=`${prefix}/${name}`;
 const type=String.fromCharCode(header[156]||48);offset+=512+Math.ceil(size/512)*512;
 if(type==='L'){longName=text(body);continue;}
 if(type==='x'||type==='g'){let cursor=0;while(cursor<body.length){const space=body.indexOf(32,cursor);assert(space>=0);const len=Number(body.subarray(cursor,space));assert(Number.isSafeInteger(len)&&len>0);const entry=body.subarray(space+1,cursor+len-1).toString('utf8');if(type==='g'){assert(!entry.startsWith('path='));globalMetadata.push(entry);}else if(entry.startsWith('path='))paxName=entry.slice(5);cursor+=len;}continue;}
 name=paxName??longName??name;paxName=null;longName=null;assert(!name.includes('..')&&!name.startsWith('/'));
 if(type==='5')continue;assert(type==='0',`Unexpected archive member type ${type}`);assert(!members.has(name));members.set(name,body);
}
assert.equal(acquisition.sourceFiles.length,189);assert.equal(members.size,189);
assert(globalMetadata.includes(`comment=${acquisition.commitSHA}`));
const prefix=`secp256k1-${acquisition.commitSHA}/`;
const checked=[];
for(const item of acquisition.sourceFiles){const raw=read(item.path);assert.equal(raw.length,item.bytes);assert.equal(hash(raw),item.rawSha256);const name=prefix+item.path.slice(acquisition.sourceDirectory.length+1);assert(members.has(name));assert.deepEqual(members.get(name),raw);checked.push({path:item.path,bytes:raw.length,rawSha256:hash(raw)});}
const licensePath=`${acquisition.sourceDirectory}/COPYING`,license=read(licensePath);assert(license.toString('utf8').includes('MIT License'));assert(license.toString('utf8').includes('Permission is hereby granted'));
const report={format:'superfast.native-signature-provider.acquisition-review.v1',reviewedAt:new Date().toISOString(),reviewer:'/root/native_review_lifecycle_review',status:'passed',professionalApproval:false,originalBodyAssociation:true,attempts:acquisition.attempts.map(a=>({path:a.bodyPath,bytes:a.bytes,rawSha256:a.sha256,url:a.url,tlsValidationProducerObservation:a.tlsCertificateValidation})),tag:{ref:ref.ref,tagObject:tag.sha,commit:tag.object.sha,upstreamVerifiedObservation:tag.verification.verified,localGPGVerification:false},archive:{...acquisition.archive,rawOriginalBodyExact:true,memberCount:members.size,headerChecks:headers,globalMetadata,allExtractedFileBytesEqualArchive:true},sourceFiles:checked,license:{path:licensePath,bytes:license.length,rawSha256:hash(license),spdx:'MIT'},reviewerHelperCorrection:'docs/progress/evidence/native-signature-provider-2026-10-13/reviewer-acquisition-helper-correction.json',limitations:['TLS validation is a preserved producer acquisition observation, not a new reviewer network request.','The local reviewer compared complete saved bodies, annotated-tag/commit linkage, archive members and all extracted bytes. Maintainer GPG keys/signature were not independently verified locally.','Upstream constant-time design claims and source attributes are not local side-channel measurements, professional or production approval.'],providerCodeExecuted:false,productionApproval:false,fundsAuthorized:false};
fs.writeFileSync(path.join(root,folder,'reviewer-acquisition.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,bodies:report.attempts.length,archiveBytes:archive.length,members:members.size,licenseSHA:report.license.rawSha256}));
