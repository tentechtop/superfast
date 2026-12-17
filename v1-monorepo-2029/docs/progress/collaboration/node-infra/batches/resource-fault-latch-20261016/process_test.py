"""Actual Linux processes and SIGKILL; error returns are private injections."""
import hashlib,json,os,pathlib,selectors,signal,subprocess,sys,time
binary,boot_test,workspace=sys.argv[1:];workspace=pathlib.Path(workspace)
children=[];cases=[];events=[];refusals=[];kills=0
def child(command,env=None):
    err=open(workspace/('resource-child-%d.stderr'%len(children)),'wb');p=subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=err,env=env,bufsize=0);children.append((p,err));return p
def event(p):
    sel=selectors.DefaultSelector();sel.register(p.stdout,selectors.EVENT_READ);deadline=time.monotonic()+15
    try:
        while time.monotonic()<deadline:
            assert sel.select(max(0,deadline-time.monotonic())),'event timeout'
            line=p.stdout.readline();assert line,'process exited before event'
            if line.startswith(b'{'):return json.loads(line)
        raise AssertionError('missing event')
    finally:sel.close()
def args(root):return [binary,'-data-dir',str(root),'-listen','127.0.0.1:0','-network-id','01'+'00'*31,'-chain-id-le','02'+'00'*31,'-genesis-hash','03'+'00'*31]
def image(root,name):
    p=root/name
    if not p.exists():return dict(exists=False)
    b=p.read_bytes();s=p.stat();return dict(exists=True,bytes=len(b),ino=s.st_ino,sha256=hashlib.sha256(b).hexdigest())
try:
    modes=['append-'+m for m in ['not_written','written_error','empty_receipt','wrong_receipt']]+['anchor-'+m for m in ['open','zero','partial','short_nil','full_error','sync_before','sync_after','directory_sync','close']]+['close-'+m for m in ['intent','clean','abort','both','append_and_both']]+['startup-'+m for m in ['intent','db','constructor','boot_and_db']]+['before-intent','r03-anchor']
    for mode in modes:
        root=workspace/mode;env=dict(os.environ,SUPERFAST_PUBLIC_TEST_RESOURCE_ROOT=str(root),SUPERFAST_PUBLIC_TEST_RESOURCE_MODE=mode)
        p=child([boot_test,'-test.run=^TestResourceFaultProcessHelper$','-test.v'],env);e=event(p)
        assert e['event'] in ['resource_fault_returned','resource_normal_cut'];p.kill();assert p.wait(timeout=10)==-signal.SIGKILL;kills+=1
        marker=image(root,'infra-terminal-fault-v1');row=dict(mode=mode,event=e,marker=marker,anchor=image(root,'infra-replay-enabled-v1'),log=image(root,'infra-replay-writes-v1.log'))
        if mode in ['before-intent','r03-anchor']:
            assert not marker['exists'];p=child(args(root));started=event(p);assert started['event']=='infra_started' and not started['chainInitialized'];assert started['storage']['recovery']=='unclean_restart';events.append(started);p.terminate();assert p.wait(timeout=10)==0
            row['result']='normal_or_no_side_effect_resume'
        else:
            assert marker['exists'] and marker['bytes']==481
            for repeat in range(2):
                r=subprocess.run(args(root),capture_output=True,timeout=15);err=r.stderr.decode(errors='replace');assert r.returncode!=0 and not r.stdout;assert 'terminal persistence fault latched' in err,err;refusals.append(dict(mode=mode,repeat=repeat,exitCode=r.returncode,stderr=err))
            assert image(root,'infra-terminal-fault-v1')==marker
            if mode=='close-clean':assert e['diskClean'] is True
            row['result']='twice_refused'
        cases.append(row)
    print(json.dumps(dict(result='passed',cases=cases,actualSIGKILLs=kills,actualStartupAcks=len(events),actualRefusals=len(refusals),events=events,refusals=refusals,injectedReturnErrors=True,physicalDeviceEIOTested=False,physicalPowerLossTested=False),indent=2))
finally:
    for p,err in children:
        if p.poll() is None:p.kill();p.wait(timeout=10)
        err.close()
