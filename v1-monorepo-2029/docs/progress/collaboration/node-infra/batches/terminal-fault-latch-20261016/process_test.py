"""Real Linux subprocesses, injected write-return faults, actual Sync and SIGKILL.
This is not a physical EIO/power-loss experiment."""
import hashlib,json,os,pathlib,selectors,signal,subprocess,sys,time
binary,boot_test,workspace=sys.argv[1:];workspace=pathlib.Path(workspace)
children=[];events=[];cases=[];refusals=[];kills=0
def child(command,env=None):
    err=open(workspace/('fault-child-%d.stderr'%len(children)),'wb')
    p=subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=err,env=env,bufsize=0);children.append((p,err));return p
def event(p):
    sel=selectors.DefaultSelector();sel.register(p.stdout,selectors.EVENT_READ);deadline=time.monotonic()+15
    try:
        while time.monotonic()<deadline:
            assert sel.select(max(0,deadline-time.monotonic())),'event timeout'
            line=p.stdout.readline();assert line,'process exited before event'
            if line.startswith(b'{'):return json.loads(line)
        raise AssertionError('missing event')
    finally:sel.close()
def kill(p):
    global kills
    p.kill();assert p.wait(timeout=10)==-signal.SIGKILL;kills+=1
def args(root):return [binary,'-data-dir',str(root),'-listen','127.0.0.1:0','-network-id','01'+'00'*31,'-chain-id-le','02'+'00'*31,'-genesis-hash','03'+'00'*31]
def refused(root,reason):
    r=subprocess.run(args(root),capture_output=True,timeout=15);err=r.stderr.decode(errors='replace')
    assert r.returncode!=0 and not r.stdout,'fault produced startup ACK'
    assert 'terminal persistence fault latched' in err or 'halted recovery history' in err,err
    refusals.append(dict(reason=reason,exitCode=r.returncode,stderr=err))
def start(root,recovery):
    p=child(args(root));e=event(p);assert e['event']=='infra_started' and not e['chainInitialized'];assert e['storage']['recovery']==recovery,e
    events.append(e);p.terminate();assert p.wait(timeout=10)==0
def image(root):
    p=root/'infra-terminal-fault-v1'
    if not p.exists():return dict(exists=False)
    b=p.read_bytes();s=p.stat();return dict(exists=True,bytes=len(b),dev=s.st_dev,ino=s.st_ino,sha256=hashlib.sha256(b).hexdigest())
def run_case(label,kind,written,cut='fault_returned',mode='',expect='refuse'):
    root=workspace/label
    env=dict(os.environ,SUPERFAST_PUBLIC_TEST_FAULT_ROOT=str(root),SUPERFAST_PUBLIC_TEST_FAULT_CUT=cut,SUPERFAST_PUBLIC_TEST_FAULT_KIND=kind,SUPERFAST_PUBLIC_TEST_FAULT_WRITTEN=str(int(written)),SUPERFAST_PUBLIC_TEST_FAULT_MODE=mode)
    p=child([boot_test,'-test.run=^TestTerminalFaultProcessHelper$','-test.v'],env);e=event(p)
    assert e['event']=='terminal_fault_cut' and e['stage']==cut and e['observedStateError'];kill(p)
    before=image(root)
    if expect=='refuse':
        assert before['exists'];refused(root,label);refused(root,'repeat '+label);assert image(root)==before,'refusal changed latch'
    else:
        assert not before['exists'];start(root,'clean_restart')
    if cut=='fault_returned' and kind=='clean':assert e['diskClean']==written,'wrong actual clean image'
    cases.append(dict(label=label,event=e,marker=before,result=expect))
try:
    for kind in ['boot','clean','halt']:
        for written in [False,True]:run_case(kind+('-written-error' if written else '-not-written'),kind,written)
    for stage in ['fault_opened','fault_written','fault_file_synced','fault_directory_synced','fault_closed','fault_ack']:
        run_case(stage,'clean',True,stage)
    for mode in ['open','zero','partial','short_nil','full_error','sync_before','sync_after','directory_sync','close']:
        run_case('marker-'+mode,'clean',True,mode=mode,expect='uncovered_absent_marker' if mode=='open' else 'refuse')
    # The observed state error exists, but SIGKILL wins before any marker. This
    # explicitly demonstrates the bounded gap, not a claimed successful latch.
    run_case('error-before-marker-kill','clean',True,'fault_before_open',expect='uncovered_pre_marker_kill')
    root=workspace/'normal-r03-crash'
    env=dict(os.environ,SUPERFAST_PUBLIC_TEST_INIT_ROOT=str(root),SUPERFAST_PUBLIC_TEST_INIT_CUT='boot_synced')
    p=child([boot_test,'-test.run=^TestInitializationProcessHelper$','-test.v'],env);e=event(p)
    assert e['event']=='initialization_cut';kill(p);assert not image(root)['exists'];start(root,'initialization_recovered')
    print(json.dumps(dict(result='passed',cases=cases,normalR03=e,actualSIGKILLs=kills,actualStartupAcks=len(events),actualRefusals=len(refusals),events=events,refusals=refusals,injectedStateWriteErrors=True,physicalDeviceEIOTested=False,physicalPowerLossTested=False),indent=2))
finally:
    for p,err in children:
        if p.poll() is None:p.kill();p.wait(timeout=10)
        err.close()
