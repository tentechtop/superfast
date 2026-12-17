"""Actual Linux enrollment cuts. No recovery/signature algorithm reimplementation."""
import hashlib,json,os,pathlib,selectors,signal,subprocess,sys,time
binary,boot_test,workspace,fixture_file=sys.argv[1:];workspace=pathlib.Path(workspace)
fixture=json.loads(pathlib.Path(fixture_file).read_text(encoding='utf-8'));cfg=fixture['scenarios'][0]['config'];config=workspace/'bootstrap.json';config.write_text(json.dumps(cfg,separators=(',',':')),encoding='utf-8');os.chmod(config,0o600)
children=[];cases=[];events=[];refusals=[];kills=0
def child(command,env=None):
    err=open(workspace/('enroll-child-%d.stderr'%len(children)),'wb');p=subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=err,env=env,bufsize=0);children.append((p,err));return p
def event(p):
    sel=selectors.DefaultSelector();sel.register(p.stdout,selectors.EVENT_READ);deadline=time.monotonic()+15
    try:
        while time.monotonic()<deadline:
            assert sel.select(max(0,deadline-time.monotonic())),'event timeout'
            line=p.stdout.readline();assert line,'process exited before event'
            if line.startswith(b'{'):return json.loads(line)
        raise AssertionError('missing event')
    finally:sel.close()
def args(root,conf=config):return [binary,'-data-dir',str(root),'-listen','127.0.0.1:0','-network-id','11'*32,'-chain-id-le','22'*32,'-genesis-hash','33'*32,'-development-bootstrap',str(conf)]
def cut_at(root,stage,seed=False,mode='',phase=''):
    global kills
    env=dict(os.environ,SUPERFAST_PUBLIC_TEST_ENROLL_ROOT=str(root),SUPERFAST_PUBLIC_TEST_ENROLL_CUT=stage,SUPERFAST_PUBLIC_TEST_ENROLL_FIXTURE=fixture_file,SUPERFAST_PUBLIC_TEST_ENROLL_SEEDED=str(int(seed)),SUPERFAST_PUBLIC_TEST_ENROLL_IO=mode,SUPERFAST_PUBLIC_TEST_ENROLL_PHASE=phase)
    p=child([boot_test,'-test.run=^TestEnrollmentProcessHelper$','-test.v'],env);e=event(p);assert e['stage']==stage;p.kill();assert p.wait(timeout=10)==-signal.SIGKILL;kills+=1;return e
def image(root):
    out={}
    for name in ['infra-enrollment-intent-v1','infra-enrollment-image-v1','development-account-journal-v1/accounts.log','infra-terminal-fault-v1']:
        p=root/name
        if p.exists():b=p.read_bytes();out[name]=dict(bytes=len(b),ino=p.stat().st_ino,sha256=hashlib.sha256(b).hexdigest())
    return out
def refused(root,reason,conf=config):
    r=subprocess.run(args(root,conf),capture_output=True,timeout=15);assert r.returncode!=0 and not r.stdout,'bad enrollment startup ACK';refusals.append(dict(reason=reason,exitCode=r.returncode,stderr=r.stderr.decode(errors='replace')))
def start(root,mode,revision=None):
    p=child(args(root));e=event(p);assert e['event']=='infra_started' and not e['chainInitialized'];v=e['developmentRecovery'];assert v['recovery']==mode and not v['fundsAuthorized'] and not v['finalized'];
    if revision is not None:assert v['revision']==str(revision)
    events.append(e);p.terminate();assert p.wait(timeout=10)==0
try:
    stages=['enrollment_before_intent','enrollment_intent_opened','enrollment_intent_written','enrollment_intent_synced','enrollment_directory','enrollment_journal_header','enrollment_image_opened','enrollment_image_written','enrollment_image_synced','enrollment_before_point','enrollment_point_ack','enrollment_clean_completed']
    for stage in stages:
        root=workspace/stage;e=cut_at(root,stage);before=image(root)
        if stage in ['enrollment_image_written','enrollment_image_synced','enrollment_before_point']:start(root,'resumed_enrollment',0);result='resumed_same_binding'
        elif stage=='enrollment_clean_completed':start(root,'replayed_same_prefix',0);result='completed_clean_replay'
        else:refused(root,stage);refused(root,'repeat '+stage);result='strict_refusal'
        cases.append(dict(stage=stage,event=e,images=before,result=result))
    root=workspace/'seeded-complete';cut_at(root,'enrollment_image_synced',True);start(root,'resumed_enrollment',2);cases.append(dict(stage='seeded-complete',result='signed_revision_2_replayed'))
    for kind in ['missing','truncated','equal_length_rewrite','valid_equal_fork','wrong_bootstrap','wrong_namespace','fault','halt']:
        root=workspace/('negative-'+kind);stage={'fault':'sealed_fault','halt':'sealed_halt'}.get(kind,'enrollment_image_synced');cut_at(root,stage,True)
        log=root/'development-account-journal-v1/accounts.log';conf=config
        if kind=='missing':log.rename(log.with_name('original-preserved'))
        elif kind=='truncated':b=log.read_bytes();log.write_bytes(b[:-1])
        elif kind=='equal_length_rewrite':b=bytearray(log.read_bytes());b[-1]^=1;log.write_bytes(b)
        elif kind=='valid_equal_fork':log.write_bytes(bytes.fromhex(fixture['fork']['files'][1]))
        elif kind in ['wrong_bootstrap','wrong_namespace']:
            changed=json.loads(json.dumps(cfg));
            if kind=='wrong_bootstrap':changed['Given']['Accounts'][0]['BalanceLE'][0]+=1
            else:changed['Namespace'][0]^=1
            conf=workspace/(kind+'.json');conf.write_text(json.dumps(changed,separators=(',',':')),encoding='utf-8')
        before=image(root);refused(root,kind,conf);refused(root,'repeat '+kind,conf)
        if kind in ['wrong_bootstrap','wrong_namespace']:start(root,'resumed_enrollment',2)
        if kind=='missing':assert not log.exists(),'missing journal recreated'
        cases.append(dict(negative=kind,images=before,result='refused'))
    for phase in ['intent','image']:
        for mode in ['partial','sync_after','close']:
            root=workspace/('io-'+phase+'-'+mode);cut_at(root,'io_error',mode=mode,phase=phase);before=image(root);assert before['infra-terminal-fault-v1']['bytes']==481;refused(root,phase+mode);refused(root,'repeat '+phase+mode);cases.append(dict(ioPhase=phase,ioMode=mode,images=before,result='fault_latched'))
    print(json.dumps(dict(result='passed',cases=cases,actualSIGKILLs=kills,actualStartupAcks=len(events),actualRefusals=len(refusals),events=events,refusals=refusals,physicalPowerLossTested=False,physicalDeviceEIOTested=False),indent=2))
finally:
    for p,err in children:
        if p.poll() is None:p.kill();p.wait(timeout=10)
        err.close()
