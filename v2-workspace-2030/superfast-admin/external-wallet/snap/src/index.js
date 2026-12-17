import {ed25519} from "@noble/curves/ed25519.js";
import {bytesToHex,hexToBytes} from "@noble/hashes/utils.js";
import {jsx,Box,Heading,Text} from "@metamask/snaps-sdk/jsx";
import {exactKeys,chain,decode58,base58,transferMessage,validateFresh} from "../../../shared/native-wallet.mjs";

const ORIGIN="http://127.0.0.1:39765";
let pending=false;
async function dialog(title,lines) {
  const content=jsx(Box,{children:[jsx(Heading,{children:title}),...lines.map(line=>jsx(Text,{children:line}))]});
  const accepted=await snap.request({method:"snap_dialog",params:{type:"confirmation",content}});
  if(accepted!==true) throw new Error("用户已取消");
}
async function seed() {
  const node=await snap.request({method:"snap_getBip32Entropy",params:{path:["m","44'","501'","0'","0'"],curve:"ed25519"}});
  if(typeof node.privateKey!=="string") throw new Error("钱包已锁定或派生不可用");
  const bytes=hexToBytes(node.privateKey.replace(/^0x/,""));
  if(bytes.length!==32) {bytes.fill(0);throw new Error("派生密钥长度无效");} return bytes;
}
const readState=async()=>await snap.request({method:"snap_manageState",params:{operation:"get"}})||{connection:null,completed:[]};
const saveState=async state=>snap.request({method:"snap_manageState",params:{operation:"update",newState:state}});
export const onRpcRequest=async({origin,request})=> {
  if(origin!==ORIGIN) throw new Error("不允许的调用来源");
  if(pending) throw new Error("钱包正在处理请求");
  pending=true;
  try {
    const state=await readState();
    if(request.method==="superfast_disconnect") {
      if(request.params!==undefined) throw new Error("断开请求字段无效");
      state.connection=null;await saveState(state);return {disconnected:true};
    }
    if(request.method==="superfast_connect") {
      const p=request.params;exactKeys(p,["chainID","chainIdentity"]);chain(p.chainID);decode58(p.chainIdentity,32);
      await dialog("连接 superfast 原生钱包",[origin,`网络：${p.chainID}`,`链身份：${p.chainIdentity}`,"公开 Ed25519 地址；每笔转账另行确认。使用 superfast 原生账户，不提供 Ethereum 账户。"]);
      const secret=await seed();
      try {const publicKey=base58(ed25519.getPublicKey(secret));state.connection={...p,publicKey};await saveState(state);return {publicKey,address:"T"+publicKey};} finally {secret.fill(0);}
    }
    if(request.method!=="superfast_transfer") throw new Error("仅支持连接、断开和固定原生转账");
    const intent=request.params;validateFresh(intent);
    const connection=state.connection;
    if(!connection || intent.from!==connection.publicKey || intent.chainID!==connection.chainID || intent.chainIdentity!==connection.chainIdentity) throw new Error("请先授权此账户与网络");
    const canonical=JSON.stringify(intent),previous=state.completed.find(e=>e.id===intent.requestID);
    if(previous) {if(previous.canonical!==canonical)throw new Error("重复请求已被篡改");return previous.result;}
    if(state.completed.length>=512) throw new Error("签名记录已达上限，请保留钱包与交易记录并联系支持；不要重复付款");
    await dialog("确认原生 SFAST 转账",[origin,`网络：${intent.chainID}`,`链身份：${intent.chainIdentity}`,`付款：T${intent.from}`,`完整收款地址：T${intent.to}`,`金额：${intent.amountLamports} lamports (1 SFAST = 1000000000 lamports)`,`手续费上限：${intent.feeLamports} lamports`,`有效期：${new Date(intent.expiresAt).toISOString()}`,"费用由本机核心报价，广播前会再次验证；签名仅用于此固定转账。"]);
    validateFresh(intent);
    const secret=await seed();
    try {
      if(base58(ed25519.getPublicKey(secret))!==intent.from)throw new Error("钱包账户已变化");
      const signature=ed25519.sign(transferMessage(intent),secret),result={signatureHex:bytesToHex(signature)};
      state.completed.push({id:intent.requestID,canonical,result});
      await saveState(state);return result;
    } finally {secret.fill(0);}
  } finally {pending=false;}
};
