const {createServer}=require("node:http");
const {readFile}=require("node:fs/promises");
const {resolve}=require("node:path");
const root=resolve(__dirname,"..");
const files=new Map([["/snap.manifest.json",["snap.manifest.json","application/json"]],["/dist/bundle.js",["dist/bundle.js","application/javascript"]],["/images/icon.svg",["images/icon.svg","image/svg+xml"]]]);
const server=createServer(async(req,res)=>{
  res.setHeader("Access-Control-Allow-Origin","*");
  res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");
  if(!["localhost:8080","127.0.0.1:8080"].includes(req.headers.host)){res.writeHead(403);res.end();return;}
  if(req.method!=="GET"){res.writeHead(405);res.end();return;}
  const file=files.get(req.url);
  if(!file){res.writeHead(404);res.end();return;}
  try{const bytes=await readFile(resolve(root,file[0]));res.writeHead(200,{"Content-Type":file[1]});res.end(bytes);}catch{res.writeHead(404);res.end();}
});
server.listen(8080,"127.0.0.1",()=>console.log("Public development Snap: http://localhost:8080 (loopback only)"));
server.on("error",error=>{console.error(error.code||"Snap server failed");process.exitCode=1;});
for(const event of ["SIGINT","SIGTERM"])process.on(event,()=>server.close());
