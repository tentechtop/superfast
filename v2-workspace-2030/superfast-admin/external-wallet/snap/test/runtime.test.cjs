const {installSnap}=require("@metamask/snaps-jest");
const {randomUUID,verify,createPublicKey}=require("node:crypto");
const {readFileSync,writeFileSync}=require("node:fs");
const path=require("node:path");
const origin="http://127.0.0.1:39765";
const network={chainID:"superfast-test",chainIdentity:"CktRuQ2mttgRGkXJtyksdKHjUdc2C4TgDzyB98oEzy8"};
function decode(value){const alphabet="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";let n=0n;for(const c of value)n=n*58n+BigInt(alphabet.indexOf(c));const hex=n.toString(16).padStart(64,"0");return Buffer.from(hex,"hex");}
async function approve(pending){const ui=await pending.getInterface({timeout:10000});expect(ui.type).toBe("confirmation");await ui.ok();const value=await pending;expect(value.response.error).toBeUndefined();return value.response.result;}
const install=()=>installSnap({options:{secretRecoveryPhrase:"abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"}});

test("official SES runtime derives public address and signs only confirmed native intents; rejects, duplicates and disconnect are enforced",async()=>{
 const snap=await install();
 const address=await approve(snap.request({origin,method:"superfast_connect",params:network}));
 expect(address.publicKey).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
 expect(address.address).toBe("T"+address.publicKey);
 if(process.env.SUPERFAST_SNAP_PUBLIC_OUTPUT)writeFileSync(process.env.SUPERFAST_SNAP_PUBLIC_OUTPUT,JSON.stringify(address));
 const intent={format:"superfast.native-transfer.v1",requestID:randomUUID(),...network,from:address.publicKey,to:"9hSR6S7WPtxmTojgo6GG3k4yDPecgJY292j7xrsUGWBu",amountLamports:"9007199254740993",feeLamports:"5000",recentBlockhash:network.chainIdentity,expiresAt:Date.now()+60000};
 const canceled=snap.request({origin,method:"superfast_transfer",params:intent});await (await canceled.getInterface()).cancel();expect((await canceled).response.error).toBeDefined();
 const signed=await approve(snap.request({origin,method:"superfast_transfer",params:intent}));expect(signed.signatureHex).toMatch(/^[a-f0-9]{128}$/);expect(Object.keys(signed)).toEqual(["signatureHex"]);
 const instruction=Buffer.alloc(12);instruction.writeUInt32LE(2);instruction.writeBigUInt64LE(9007199254740993n,4);
 const message=Buffer.concat([Buffer.from([1,0,1,3]),decode(intent.from),decode(intent.to),Buffer.alloc(32),decode(intent.recentBlockhash),Buffer.from([1,2,2,0,1,12]),instruction]);
 expect(verify(null,message,createPublicKey({key:Buffer.concat([Buffer.from("302a300506032b6570032100","hex"),decode(intent.from)]),format:"der",type:"spki"}),Buffer.from(signed.signatureHex,"hex"))).toBe(true);
 expect((await snap.request({origin,method:"superfast_transfer",params:intent})).response.result).toEqual(signed);
 for(const params of [{...intent,to:intent.from},{...intent,amountLamports:"18446744073709551616"},{...intent,message:"arbitrary"},{...intent,chainID:"changed"},{...intent,expiresAt:Date.now()-1}])expect((await snap.request({origin,method:"superfast_transfer",params})).response.error).toBeDefined();
 expect((await snap.request({origin:"https://untrusted.invalid",method:"superfast_connect",params:network})).response.error).toBeDefined();
 await snap.request({origin,method:"superfast_disconnect"});expect((await snap.request({origin,method:"superfast_transfer",params:intent})).response.error).toBeDefined();
});

if(process.env.SUPERFAST_SNAP_ACCEPTANCE_JOB) test("official runtime signs the real isolated chain intent without exporting entropy",async()=>{
 const jobPath=path.resolve(process.env.SUPERFAST_SNAP_ACCEPTANCE_JOB);
 if(!jobPath.includes("superfast-stage-wallet-"))throw new Error("Only this round's isolated stage is allowed");
 const job=JSON.parse(readFileSync(jobPath,"utf8")),snap=await install();
 const address=await approve(snap.request({origin,method:"superfast_connect",params:{chainID:job.chainID,chainIdentity:job.chainIdentity}}));
 expect(address.publicKey).toBe(job.from);
 const result=await approve(snap.request({origin,method:"superfast_transfer",params:job}));
 writeFileSync(jobPath+".signed.json",JSON.stringify(result),{flag:"wx"});
});
