"""Actual Linux enable/write cuts and anchored log loss; public signed fixture."""
import hashlib,json,os,pathlib,selectors,signal,subprocess,sys,time
binary,boot_test,workspace,fixture_file=sys.argv[1:]
workspace=pathlib.Path(workspace)
fixture=json.loads(pathlib.Path(fixture_file).read_text(encoding='utf-8'))
config=workspace/'bootstrap.json';config.write_text(json.dumps(fixture['scenarios'][0]['config'],separators=(',',':')),encoding='utf-8');os.chmod(config,0o600)
children=[];cuts=[];events=[];refusals=[];kills=0
def child(command,env=None):
    err=open(workspace/('anchor-child-%d.stderr'%len(children)),'wb')
    p=subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=err,env=env,bufsize=0);children.append((p,err));return p
def event(p):
    deadline=time.monotonic()+15;sel=selectors.DefaultSelector();sel.register(p.stdout,selectors.EVENT_READ)
    try:
        while time.monotonic()<deadline:
            assert sel.select(max(0,deadline-time.monotonic())),'event timeout'
            line=p.stdout.readline();assert line,'process stopped before observation'
            if line.startswith(b'{'):return json.loads(line)
        raise AssertionError('no event')
    finally:sel.close()
def args(root):return [binary,'-data-dir',str(root),'-listen','127.0.0.1:0','-network-id','11'*32,'-chain-id-le','22'*32,'-genesis-hash','33'*32]
def kill(p):
    global kills
    p.kill();assert p.wait(timeout=10)==-signal.SIGKILL;kills+=1
def cut_at(root,stage):
    env=dict(os.environ,SUPERFAST_PUBLIC_TEST_REPLAY_ROOT=str(root),SUPERFAST_PUBLIC_TEST_REPLAY_CUT=stage,SUPERFAST_PUBLIC_TEST_REPLAY_FIXTURE=fixture_file)
    p=child([boot_test,'-test.run=^TestReplayWriteProcessHelper$','-test.v'],env);cut=event(p)
    assert cut['event']=='replay_write_cut' and cut['stage']==stage;kill(p);return cut
def start(command):
    p=child(command);e=event(p);assert e['event']=='infra_started' and not e['chainInitialized'] and p.poll() is None;events.append(e);return p,e
def stop(p):p.terminate();assert p.wait(timeout=10)==0
def refused(root,reason):
    r=subprocess.run(args(root),capture_output=True,timeout=15);stderr=r.stderr.decode(errors='replace')
    assert r.returncode!=0 and not r.stdout,'hazard produced startup ACK'
    assert 'replay enable anchor' in stderr or 'checkpoint write intent' in stderr,stderr
    refusals.append(dict(reason=reason,exitCode=r.returncode,stderr=stderr))
def images(root):
    out={}
    for name in ['infra-replay-enabled-v1','infra-replay-writes-v1.log']:
        p=root/name
        if p.exists():
            s=p.stat();out[name]=dict(bytes=s.st_size,dev=s.st_dev,ino=s.st_ino,sha256=hashlib.sha256(p.read_bytes()).hexdigest())
    return out
try:
    stages=['replay_before_enable','replay_log_header','replay_anchor_opened','replay_anchor_written','replay_anchor_synced','replay_intent_ack','replay_db_ack','replay_success_ack','replay_clean_closed']
    for stage in stages:
        root=workspace/stage;cut=cut_at(root,stage);cut['imagesBeforeReopen']=images(root)
        if stage in ['replay_before_enable','replay_anchor_written','replay_anchor_synced']:
            if stage=='replay_before_enable':assert not (root/'infra-replay-writes-v1.log').exists()
            else:assert (root/'infra-replay-enabled-v1').stat().st_size==610 and (root/'infra-replay-writes-v1.log').stat().st_size==138
            p,e=start(args(root));assert e['storage']['recovery']=='unclean_restart' and 'developmentRecovery' not in e;stop(p);cut['result']='complete_image_resynchronized_without_checkpoint'
        elif stage=='replay_clean_closed':
            p,e=start(args(root)+['-development-bootstrap',str(config)]);assert e['developmentRecovery']['revision']=='2' and not e['developmentRecovery']['fundsAuthorized'];assert e['developmentRecovery']['localStateId']==fixture['scenarios'][0]['states'][1]['stateID'];kill(p)
            p,reopened=start(args(root)+['-development-bootstrap',str(config)]);assert reopened['storage']['recovery']=='unclean_restart';stop(p);cut['result']='exact_clean_then_read_only_unclean_restart'
        else:
            refused(root,stage);refused(root,'repeat '+stage);cut['result']='refused_without_startup_ack'
        cuts.append(cut)
    negatives=[]
    for kind in ['missing','identical_copy','new_empty_header','same_inode_wrong_header','wrong_baseline','wrong_root_inode']:
        root=workspace/('enabled-'+kind);cut_at(root,'replay_anchor_synced');original=images(root)
        log=root/'infra-replay-writes-v1.log';anchor=root/'infra-replay-enabled-v1'
        if kind in ['missing','identical_copy','new_empty_header']:
            b=log.read_bytes();log.rename(root/'original-log-preserved');
            if kind!='missing':log.write_bytes(b if kind=='identical_copy' else b[:138]);os.chmod(log,0o600)
        elif kind=='same_inode_wrong_header':
            b=bytearray(log.read_bytes());b[10]^=1;log.write_bytes(b)
        else:
            b=bytearray(anchor.read_bytes())
            if kind=='wrong_baseline':
                pbody=b'SFRPLY01'+(1).to_bytes(2,'little')+b'\x66'*32+b'\x77'*32+b'\x88'*32+(1).to_bytes(8,'little')+(680).to_bytes(8,'little')+b'\x99'*32
                b[391]=1;b[392:578]=pbody+hashlib.sha256(pbody).digest()
            else:b[229:237]=(int.from_bytes(b[229:237],'little')+1).to_bytes(8,'little')
            b[578:610]=hashlib.sha256(b[:578]).digest();anchor.write_bytes(b)
        refused(root,kind);refused(root,'repeat '+kind)
        if kind=='missing':assert not log.exists(),'missing log recreated'
        negatives.append(dict(kind=kind,original=original,altered=images(root)))
    print(json.dumps(dict(result='passed',cuts=cuts,negativeImages=negatives,actualSIGKILLs=kills,actualStartupAcks=len(events),actualRefusals=len(refusals),events=events,refusals=refusals,physicalPowerLossTested=False),indent=2))
finally:
    for p,err in children:
        if p.poll() is None:p.kill();p.wait(timeout=10)
        err.close()
