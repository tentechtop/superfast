"""Real Linux initialization error returns vs ordinary no-error crash cuts."""
import hashlib,json,os,pathlib,selectors,signal,subprocess,sys,time
binary,boot_test,workspace=sys.argv[1:];workspace=pathlib.Path(workspace)
children=[];cases=[];events=[];refusals=[];kills=0
def child(command,env=None):
    err=open(workspace/('init-fault-child-%d.stderr'%len(children)),'wb');p=subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=err,env=env,bufsize=0);children.append((p,err));return p
def event(p):
    sel=selectors.DefaultSelector();sel.register(p.stdout,selectors.EVENT_READ);deadline=time.monotonic()+15
    try:
        while time.monotonic()<deadline:
            assert sel.select(max(0,deadline-time.monotonic())),'event timeout';line=p.stdout.readline();assert line,'process exited before event'
            if line.startswith(b'{'):return json.loads(line)
        raise AssertionError('missing event')
    finally:sel.close()
def kill(p):
    global kills
    p.kill();assert p.wait(timeout=10)==-signal.SIGKILL;kills+=1
def args(root):return [binary,'-data-dir',str(root),'-listen','127.0.0.1:0','-network-id','01'+'00'*31,'-chain-id-le','02'+'00'*31,'-genesis-hash','03'+'00'*31]
def images(root):
    out={'kvExists':(root/'infra-kv-v1').exists()}
    for name in ['infra-identity-v1','infra-initialized-v1','infra-terminal-fault-v1']:
        p=root/name
        if p.exists():b=p.read_bytes();out[name]=dict(bytes=len(b),ino=p.stat().st_ino,sha256=hashlib.sha256(b).hexdigest())
    return out
def refused(root,reason,latched=False):
    r=subprocess.run(args(root),capture_output=True,timeout=15);err=r.stderr.decode(errors='replace');assert r.returncode!=0 and not r.stdout,'failed initialization ACK'
    if latched:assert 'terminal persistence fault latched' in err,err
    refusals.append(dict(reason=reason,exitCode=r.returncode,stderr=err))
def start(root,recovery):
    p=child(args(root));e=event(p);assert e['event']=='infra_started' and not e['chainInitialized'] and e['storage']['recovery']==recovery,e;events.append(e);p.terminate();assert p.wait(timeout=10)==0
def error_case(phase,mode,label=None):
    root=workspace/(label or (phase+'-'+mode));env=dict(os.environ,SUPERFAST_PUBLIC_TEST_INIT_FAULT_ROOT=str(root),SUPERFAST_PUBLIC_TEST_INIT_FAULT_PHASE=phase,SUPERFAST_PUBLIC_TEST_INIT_FAULT_MODE=mode)
    p=child([boot_test,'-test.run=^TestInitFaultProcessHelper$','-test.v'],env);e=event(p);kill(p);before=images(root)
    if mode in ['marker_open_fail','premarker_kill']:
        assert 'infra-terminal-fault-v1' not in before;start(root,'unclean_restart');result='explicit_uncovered_absent_marker'
    else:
        latched=phase in ['identity','completion','kv','kv_parent'] and mode!='partial'
        if latched:assert before['infra-terminal-fault-v1']['bytes']==481 and e['leaseHeldAtMarkerACK']
        else:assert 'infra-terminal-fault-v1' not in before
        refused(root,phase+mode,latched);refused(root,'repeat '+phase+mode,latched);result='latched_refusal' if latched else 'existing_strict_refusal'
        if phase=='identity' and latched:assert not (root/'infra-kv-v1').exists(),'KV created to observe initialization fault'
        if phase=='unsafe_root':assert 'infra-terminal-fault-v1' not in images(pathlib.Path(str(root)+'.original'))
    cases.append(dict(phase=phase,mode=mode,event=e,before=before,result=result))
try:
    for phase in ['identity','completion']:
        for mode in ['full_error','sync_before','sync_after','directory_sync','close']:error_case(phase,mode)
    for phase in ['root','root_parent','kv','kv_parent']:error_case(phase,'directory_error')
    for phase in ['identity','completion']:error_case(phase,'partial')
    error_case('unsafe_root','phase_drift')
    error_case('completion','marker_open_fail');error_case('completion','premarker_kill')
    for stage in ['intent_opened','intent_written','intent_synced','kv_created','completion_opened','completion_written','completion_synced']:
        root=workspace/('normal-'+stage);env=dict(os.environ,SUPERFAST_PUBLIC_TEST_INIT_ROOT=str(root),SUPERFAST_PUBLIC_TEST_INIT_CUT=stage)
        p=child([boot_test,'-test.run=^TestInitializationProcessHelper$','-test.v'],env);e=event(p);assert e['stage']==stage;kill(p);before=images(root);assert 'infra-terminal-fault-v1' not in before
        if stage in ['intent_opened','completion_opened']:refused(root,stage);refused(root,'repeat '+stage);result='normal_partial_strict_refusal'
        else:start(root,'initialization_recovered' if stage in ['intent_written','intent_synced','kv_created'] else 'unclean_restart');result='normal_r03_resume'
        cases.append(dict(normalStage=stage,before=before,result=result))
    print(json.dumps(dict(result='passed',cases=cases,actualSIGKILLs=kills,actualStartupAcks=len(events),actualRefusals=len(refusals),events=events,refusals=refusals,injectedReturnErrors=True,physicalPowerLossTested=False,physicalDeviceEIOTested=False),indent=2))
finally:
    for p,err in children:
        if p.poll() is None:p.kill();p.wait(timeout=10)
        err.close()
