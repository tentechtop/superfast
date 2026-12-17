import assert from 'node:assert/strict';
import { encode, decode, fromJsonValue } from '../../../../tests/protocol/encoding/codec.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const path='tests/protocol/encoding/codec.mjs';
const hash=()=>createHash('sha256').update(readFileSync(path,'utf8').replace(/\r\n/g,'\n')).digest('hex');
const startHash=hash();
const bytes=h=>new Uint8Array(Buffer.from(h,'hex'));
const hex=a=>Buffer.from(a).toString('hex');
const checks=[];
function check(id,f){try{f();checks.push({id,result:'passed'});}catch(e){checks.push({id,result:'failed',message:e.message});}}
function reject(id,code,f){check(id,()=>assert.throws(f,e=>e?.name==='CodecError'&&e.code===code));}
const literals=[
 ['u16-LE','u16',0x1234,'3412'],
 ['u32-max','u32',4294967295,'ffffffff'],
 ['u64-above-53','u64',9007199254740993n,'0100000000002000'],
 ['u128-byte-pattern','u128',0x100f0e0d0c0b0a090807060504030201n,'0102030405060708090a0b0c0d0e0f10'],
 ['utf8-cjk-astral','string','中💰','07000000e4b8adf09f92b0'],
 ['bom','string','\ufeff','03000000efbbbf'],
 ['unicode-composed','string','é','02000000c3a9'],
 ['unicode-decomposed','string','e\u0301','0300000065cc81'],
 ['bytes-one-prefix','bytes',new Uint8Array([0,254,255]),'0300000000feff'],
 ['fixed-no-prefix',{type:'fixedbytes',length:3},new Uint8Array([1,2,3]),'010203'],
 ['option-none',{type:'option',value:'unit'},null,'00'],
 ['option-unit-some',{type:'option',value:'unit'},{some:null},'01'],
 ['enum-declared-order',{type:'enum',variants:['unit','string']},{index:1,value:'中'},'0103000000e4b8ad'],
];
for(const[id,s,v,h]of literals)check(id,()=>{assert.equal(hex(encode(s,v)),h);assert.deepEqual(decode(s,bytes(h)),v);});
reject('u64-Number','TYPE',()=>encode('u64',1));
reject('u64-overflow','RANGE',()=>encode('u64',1n<<64n));
reject('u128-negative','RANGE',()=>encode('u128',-1n));
reject('u32-negative-zero','RANGE',()=>encode('u32',-0));
reject('bool-02','TAG',()=>decode('bool',bytes('02')));
reject('option-02','TAG',()=>decode({type:'option',value:'u8'},bytes('02')));
reject('enum-out-of-schema','TAG',()=>decode({type:'enum',variants:['unit','u8']},bytes('02')));
reject('trailing-unit','TRAILING',()=>decode('unit',bytes('00')));
reject('trunc-u128','TRUNCATED',()=>decode('u128',bytes('0000')));
reject('trunc-bytes','TRUNCATED',()=>decode('bytes',bytes('02000000aa')));
reject('huge-length-ffff','LIMIT_COLLECTION',()=>decode('bytes',bytes('ffffffff')));
reject('utf8-overlong','UTF8',()=>decode('string',bytes('02000000c080')));
reject('utf8-surrogate','UTF8',()=>decode('string',bytes('03000000eda080')));
reject('utf8-too-high','UTF8',()=>decode('string',bytes('04000000f4908080')));
reject('lone-surrogate','SURROGATE',()=>encode('string','\ud800'));
reject('byte-cap-not-character','LIMIT_STRING',()=>encode('string','中',{maxStringBytes:2}));
reject('output-prefix-in-budget','LIMIT_OUTPUT',()=>encode('string','',{maxOutputBytes:3}));
reject('input-cap','LIMIT_INPUT',()=>decode('u16',bytes('3412'),{maxInputBytes:1}));
reject('unknown-budget','LIMIT_CONFIG',()=>encode('unit',null,{typo:0}));
reject('budget-cannot-increase','LIMIT_CONFIG',()=>encode('unit',null,{maxInputBytes:65537}));
reject('nested-option','SCHEMA',()=>encode({type:'option',value:{type:'option',value:'unit'}},null));
reject('schema-hidden-extra','SCHEMA',()=>{const s={type:'fixedbytes',length:0};Object.defineProperty(s,'extra',{value:true});encode(s,new Uint8Array());});
reject('some-hidden-extra','TYPE',()=>{const v={some:true};Object.defineProperty(v,'extra',{value:true});encode({type:'option',value:'bool'},v);});
reject('some-symbol-extra','TYPE',()=>encode({type:'option',value:'bool'},{some:true,[Symbol('extra')]:true}));
let getterCalls=0;
reject('some-accessor-no-callback','TYPE',()=>encode({type:'option',value:'string'},{get some(){getterCalls++;return '\ud800';}}));
check('some-accessor-zero-calls',()=>assert.equal(getterCalls,0));
reject('some-proxy','TYPE',()=>encode({type:'option',value:'bool'},new Proxy({some:false},{get(){throw new Error('trap executed');}})));
reject('bytes-proxy','TYPE',()=>decode('unit',new Proxy(new Uint8Array(),{})));
reject('schema-proxy','SCHEMA',()=>encode(new Proxy({type:'fixedbytes',length:0},{}),new Uint8Array()));
reject('limits-proxy','LIMIT_CONFIG',()=>encode('unit',null,new Proxy({},{})));
reject('byte-length-shadow','TYPE',()=>{const a=new Uint8Array([0]);Object.defineProperty(a,'length',{value:0});decode('unit',a);});
reject('byte-subarray-shadow','TYPE',()=>{const a=bytes('010000002a');Object.defineProperty(a,'subarray',{value:()=>new Uint8Array([99])});decode('bytes',a);});
reject('buffer-not-canonical-bytearray','TYPE',()=>decode('unit',Buffer.alloc(0)));
reject('shared-bytearray','TYPE',()=>decode('unit',new Uint8Array(new SharedArrayBuffer(0))));
reject('detached-bytearray','TYPE',()=>{const a=new Uint8Array([1]);structuredClone(a.buffer,{transfer:[a.buffer]});decode('unit',a);});
reject('variants-holes','SCHEMA',()=>encode({type:'enum',variants:Array(1)},{index:0,value:null}));
reject('oversized-hex-before-parse','LIMIT_COLLECTION',()=>fromJsonValue('bytes',{hexBytes:'zz'.repeat(20)},{maxCollectionBytes:1}));
reject('oversized-decimal-before-parse','RANGE',()=>fromJsonValue('u128',{decimal:'x'.repeat(40)}));
check('decode-bytes-copy',()=>{const input=bytes('020000000102');const out=decode('bytes',input);input[4]=99;assert.deepEqual(out,new Uint8Array([1,2]));out[1]=88;assert.equal(input[5],2);});
check('decode-fixed-copy',()=>{const input=bytes('0102');const out=decode({type:'fixedbytes',length:2},input);input[0]=99;assert.equal(out[0],1);out[1]=88;assert.equal(input[1],2);});
check('encode-bytes-copy',()=>{const input=new Uint8Array([1,2]);const out=encode('bytes',input);input[0]=99;assert.equal(out[4],1);out[5]=88;assert.equal(input[1],2);});
check('input-offset-correct',()=>{const whole=bytes('ff020000000102ff');const input=new Uint8Array(whole.buffer,1,6);assert.deepEqual(decode('bytes',input),new Uint8Array([1,2]));});
const endHash=hash();
const failed=checks.filter(c=>c.result!=='passed');
const result=failed.length===0&&startHash===endHash?'passed':'failed';
console.log(JSON.stringify({result,actualExitCode:result==='passed'?0:1,command:'node .build/f2-review-final.mjs',source:path,startHash,endHash,literalCount:literals.length,count:checks.length,checks}));
process.exitCode=result==='passed'?0:1;
