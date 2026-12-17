/** User-configured text API only. No tools, chain state or funds authority. */
export const reasoningEfforts = ['default', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type AiEffort = (typeof reasoningEfforts)[number];
export interface AiConfig { readonly endpoint: string; readonly apiKey: string; readonly model: string; readonly effort: AiEffort }
export interface ChatMessage { readonly role: 'user' | 'assistant'; readonly content: string }
export interface AiHttpRequest { readonly id: number; readonly url: string; readonly method: 'GET' | 'POST'; readonly apiKey: string; readonly body: string }
export interface AiTransport { request(input: AiHttpRequest): Promise<{status: number; body: string}>; cancel(id: number): void }
export type AiErrorCode = 'CONFIG' | 'MODEL' | 'MESSAGES' | 'SECRET_INPUT' | 'NETWORK' | 'TIMEOUT' | 'CANCELLED' | 'UNAVAILABLE' | 'HTTP' | 'RESPONSE' | 'RESPONSE_LIMIT' | 'INCOMPLETE' | 'MODEL_MISMATCH';
export class AiClientError extends Error { constructor(readonly code: AiErrorCode, readonly status?: number) { super(code); this.name = 'AiClientError'; } }
const systemMessage = '你是Superfast钱包的AI助手。当前只提供文字对话和解释，没有钱包密钥、实时链状态或交易执行工具。不能声称已查询实时余额、已签名、已广播或交易成功。不要索取或复述助记词、私钥或API密钥。链上写操作必须另行由钱包逐笔核对确认。';
function fail(code: AiErrorCode, status?: number): never { throw new AiClientError(code, status); }
function fields(value: unknown, names: readonly string[], code: AiErrorCode): Record<string, unknown> {
  try {
    if (!value || typeof value !== 'object') throw 0;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw 0;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== names.length || keys.some(k => typeof k !== 'string' || !names.includes(k))) throw 0;
    const out: Record<string,unknown> = Object.create(null);
    for (const n of names) { const d=Object.getOwnPropertyDescriptor(value,n);if(!d || !d.enumerable || !Object.hasOwn(d,'value'))throw 0;out[n]=d.value as unknown; }
    return out;
  } catch { fail(code); }
}
export function normalizeAiEndpoint(value: string): string {
  try {
    if(typeof value!=='string' || value.length>2048 || value.trim()!==value || !value)throw 0;
    const u=new URL(value);
    const p=u.pathname.replace(/\/+$/, '');
    if(u.username || u.password || u.search || u.hash || (p!=='' && p!=='/v1'))throw 0;
    const loopback=['127.0.0.1','localhost','[::1]'].includes(u.hostname);
    if(u.protocol!=='https:' && !(u.protocol==='http:' && loopback))throw 0;
    if(!u.hostname)throw 0;
    return u.origin;
  }catch{fail('CONFIG');}
}
function modelID(value: unknown, allowEmpty: boolean): string {
  if(typeof value!=='string' || value.length>200 || (value!=='' && !/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(value)) || (!allowEmpty && !value))fail('MODEL');
  return value;
}
export function validateAiConfig(input: AiConfig): AiConfig {
  const f=fields(input,['endpoint','apiKey','model','effort'],'CONFIG');
  const endpoint=normalizeAiEndpoint(f.endpoint as string);
  if(typeof f.apiKey!=='string' || f.apiKey.length<8 || f.apiKey.length>8192 || /[^\x21-\x7e]/.test(f.apiKey))fail('CONFIG');
  if(typeof f.effort!=='string' || !(reasoningEfforts as readonly string[]).includes(f.effort))fail('CONFIG');
  const model=modelID(f.model,true);if(model.includes(f.apiKey))fail('SECRET_INPUT');
  return Object.freeze({endpoint,apiKey:f.apiKey,model,effort:f.effort as AiEffort});
}
/** Product only enables text candidates; discovery alone proves no capability. */
export function isTextModelCandidate(id: string): boolean { return !/(?:image|embedding|transcrib|realtime|(?:^|[-_/])tts(?:$|[-_/])|review)/i.test(id); }
function requestID(id:number): void { if(!Number.isSafeInteger(id)||id<1||id>2147483647)fail('CONFIG'); }
async function request(config:AiConfig, transport:AiTransport, id:number, method:'GET'|'POST',path:string,body:string):Promise<unknown>{
  requestID(id);
  let response:{status:number;body:string};
  try { response=await transport.request({id,url:config.endpoint+path,method,apiKey:config.apiKey,body}); }
  catch(e){if(e instanceof AiClientError)throw e;fail('NETWORK');}
  if(!response || !Number.isInteger(response.status) || typeof response.body!=='string')fail('RESPONSE');
  if(response.status!==200)fail('HTTP',response.status);
  if(response.body.length>1048576)fail('RESPONSE_LIMIT');
  let parsed:unknown;try{parsed=JSON.parse(response.body) as unknown;}catch{fail('RESPONSE');}
  return parsed;
}
export async function listAiModels(input:AiConfig, transport:AiTransport,id:number):Promise<string[]>{
  const c=validateAiConfig(input),v=await request(c,transport,id,'GET','/v1/models','');
  if(!v || typeof v!=='object' || !Array.isArray((v as {data?:unknown}).data))fail('RESPONSE');
  const data=(v as {data:unknown[]}).data;if(data.length>128)fail('RESPONSE_LIMIT');
  const out:string[]=[];
  for(const item of data){if(!item || typeof item!=='object')fail('RESPONSE');const id=modelID((item as {id?:unknown}).id,false);if(id.includes(c.apiKey))fail('SECRET_INPUT');if(out.includes(id))fail('RESPONSE');out.push(id);}
  return out;
}
function messagesCopy(input:readonly ChatMessage[], key:string):ChatMessage[]{
  if(!Array.isArray(input) || input.length<1 || input.length>32)fail('MESSAGES');
  const out:ChatMessage[]=[];let total=0;
  for(const v of input){const f=fields(v,['role','content'],'MESSAGES');if((f.role!=='user' && f.role!=='assistant') || typeof f.content!=='string' || !f.content.trim() || f.content.length>8000)fail('MESSAGES');
    if(f.content.includes(key) || /(?:private[_ -]?key|私钥)\s*[:=]\s*(?:0x)?[0-9a-f]{64}\b/i.test(f.content) || /(?:mnemonic|seed phrase|助记词)\s*[:=]/i.test(f.content))fail('SECRET_INPUT');
    total+=f.content.length;if(total>64000)fail('MESSAGES');out.push({role:f.role,content:f.content});
  }
  if(out.at(-1)?.role!=='user')fail('MESSAGES');return out;
}
export async function sendAiChat(input:AiConfig,messages:readonly ChatMessage[],transport:AiTransport,id:number):Promise<{text:string;responseModel:string}>{
  const c=validateAiConfig(input);modelID(c.model,false);if(!isTextModelCandidate(c.model))fail('MODEL');
  const owned=messagesCopy(messages,c.apiKey);
  const body=JSON.stringify({model:c.model,messages:[{role:'system',content:systemMessage},...owned],stream:false,store:false,max_completion_tokens:2048,...(c.effort==='default'?{}:{reasoning_effort:c.effort})});
  if(body.length>131072)fail('MESSAGES');
  const v=await request(c,transport,id,'POST','/v1/chat/completions',body);
  if(!v || typeof v!=='object')fail('RESPONSE');
  const data=v as {choices?:unknown;model?:unknown};
  const responseModel=modelID(data.model,false);if(responseModel.includes(c.apiKey))fail('SECRET_INPUT');
  if(responseModel!==c.model && !responseModel.startsWith(c.model+'-'))fail('MODEL_MISMATCH');
  if(!Array.isArray(data.choices)||data.choices.length!==1)fail('RESPONSE');
  const choice=data.choices[0] as {finish_reason?:unknown;message?:unknown};
  if(!choice || typeof choice!=='object')fail('RESPONSE');
  if(choice.finish_reason!=='stop')fail('INCOMPLETE');
  const message=choice.message as {role?:unknown;content?:unknown;tool_calls?:unknown;function_call?:unknown};
  if(!message || typeof message!=='object' || message.role!=='assistant' || message.tool_calls!=null || message.function_call!=null || typeof message.content!=='string' || !message.content.trim())fail('RESPONSE');
  if(message.content.length>32000)fail('RESPONSE_LIMIT');if(message.content.includes(c.apiKey))fail('SECRET_INPUT');
  return {text:message.content,responseModel};
}
