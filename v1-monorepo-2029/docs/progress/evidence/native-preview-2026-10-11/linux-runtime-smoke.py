import hashlib,http.client,json,os,platform,select,socket,subprocess,time
from pathlib import Path
root=Path('/mnt/f/workSpace2029/superfast')
binary=root/'.build/superfast-node-linux-amd64'
receipt={'environment':{'system':platform.platform(),'distribution':'Ubuntu-22.04 WSL2','build':'Windows Go 1.24.6 cross compile linux/amd64'},'binarySha256':hashlib.sha256(binary.read_bytes()).hexdigest(),'checks':[],'scope':'actual Linux process and HTTP; not Linux-native compilation/race or standalone Linux distribution acceptance'}
process=None

def start():
 p=subprocess.Popen([str(binary),'--listen','127.0.0.1:0'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
 if not select.select([p.stdout],[],[],5)[0]:
  p.terminate();p.communicate(timeout=5);raise RuntimeError('No runtime startup event')
 event=json.loads(p.stdout.readline())
 host_port=event['endpoint'].removeprefix('http://')
 host,port=host_port.rsplit(':',1)
 return p,event,host,int(port)

def req(host,port,path,method='GET',bad_host=False):
 c=http.client.HTTPConnection(host,port,timeout=3)
 try:
  c.request(method,path,headers={'Host':'attacker.invalid'} if bad_host else {})
  r=c.getresponse();return r.status,json.loads(r.read()),dict(r.getheaders())
 finally:c.close()

def checked(name,condition,details=None):
 receipt['checks'].append({'name':name,'result':'passed' if condition else 'failed','details':details})
 if not condition:raise AssertionError(name)

try:
 version=subprocess.run([str(binary),'--version'],capture_output=True,text=True,timeout=5)
 checked('software version',version.returncode==0 and version.stdout.strip()=='0.0.1-dev')
 process,event,host,port=start()
 status,data,headers=req(host,port,'/v1/runtime')
 checked('actual runtime identity/platform/empty capabilities',status==200 and data['process']['pid']==process.pid and data['process']['os']=='linux' and data['process']['arch']=='amd64' and data['chain'] is None and all(x is False for x in data['capabilities'].values()),data)
 checked('no-store',headers.get('Cache-Control')=='no-store')
 checked('liveness',req(host,port,'/health/live')[0]==200)
 checked('chain readiness correctly false',req(host,port,'/health/ready')[0]==503)
 checked('write methods rejected',req(host,port,'/v1/runtime','POST')[0]==405)
 checked('untrusted Host rejected',req(host,port,'/v1/runtime',bad_host=True)[0]==400)
 checked('unknown path rejected',req(host,port,'/v1/not-present')[0]==404)
 previous_id=data['instanceId']
 process.terminate();_,stderr=process.communicate(timeout=5)
 checked('SIGTERM shutdown',process.returncode==0,{'returnCode':process.returncode,'stderr':stderr})
 process=None
 disconnected=False
 try:req(host,port,'/v1/runtime')
 except (ConnectionError,OSError):disconnected=True
 checked('disconnected endpoint',disconnected)
 process,event,host,port=start()
 status,data,_=req(host,port,'/v1/runtime')
 checked('restart generates new instance identity',status==200 and data['instanceId']!=previous_id)
 for arg,name in [('0.0.0.0:0','remote bind rejected'),('localhost:0','DNS listen rejected')]:
  result=subprocess.run([str(binary),'--listen',arg],capture_output=True,text=True,timeout=5)
  checked(name,result.returncode!=0,{'returnCode':result.returncode,'stderr':result.stderr.strip()})
 receipt['result']='passed'
except Exception as error:
 receipt['result']='failed';receipt['error']=str(error)
 raise
finally:
 if process is not None:
  process.terminate()
  try:process.communicate(timeout=5)
  except subprocess.TimeoutExpired:process.kill();process.communicate(timeout=5)
 receipt['runtimeResources']='Only this test\'s child processes stopped; no running node retained.'
 (root/'.build/linux-runtime-smoke-2026-10-11.json').write_text(json.dumps(receipt,indent=2)+'\n')
 print(json.dumps({'result':receipt.get('result'),'checks':len(receipt['checks']),'scope':receipt['scope']}))
