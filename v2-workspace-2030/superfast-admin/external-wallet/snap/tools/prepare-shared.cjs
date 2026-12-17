const {readFileSync,existsSync,mkdirSync,copyFileSync}=require("node:fs");
const {resolve,dirname}=require("node:path");
const packageRoot=resolve(__dirname,".."),workspace=resolve(packageRoot,"../.."),metadata=resolve(workspace,"package.json"),destination=resolve(packageRoot,"shared/native-wallet.mjs");
if(existsSync(metadata)&&JSON.parse(readFileSync(metadata,"utf8")).name==="superfast-admin"){
  mkdirSync(dirname(destination),{recursive:true});copyFileSync(resolve(workspace,"shared/native-wallet.mjs"),destination);
}else if(!existsSync(destination))throw new Error("Missing hash-verified shared codec in review package");
