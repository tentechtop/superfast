const fs = require('node:fs');
const crypto = require('node:crypto');
const dir = 'docs/progress/evidence/voice-system-choice-2026-10-16';
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const rawHash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const lfHash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p, 'utf8').replace(/\r\n?/g, '\n')).digest('hex');
const bind = (path) => ({ path, rawSha256: rawHash(path), lfSha256: lfHash(path) });
const save = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const before = read(`${dir}/before.json`);
const changed = new Set(before.map((x) => x.path));
const old = read('docs/progress/evidence/agent-api-voice-2026-10-15/closure.json');
const separatelyReviewed = ['scripts/check-node-infra.mjs'];
const preserved = old.sources.filter((s) => !changed.has(s.path) && !separatelyReviewed.includes(s.path));
for (const s of preserved) if (lfHash(s.path) !== s.lfSha256) throw Error(`unexpected old Agent drift ${s.path}`);
const speechPath = 'native/ai-access/android/src/main/java/com/superfast/aiaccess/WalletSpeechModule.kt';
const speech = fs.readFileSync(speechPath, 'utf8');
const settings = fs.readFileSync('packages/wallet-ui/src/VoiceSettings.tsx', 'utf8');
const compiled = fs.readFileSync(`${dir}/native-speech-bytecode.raw.txt`, 'utf8');
if (!speech.includes('SpeechRecognizer.createSpeechRecognizer') ||
    /SpeechConfig|HttpURLConnection|MediaRecorder|AudioMultipart|apiKey/.test(speech) ||
    /readSettings|writeSettings|apiKey|TextInput/.test(settings) ||
    /SpeechConfig|HttpURLConnection|MediaRecorder|AudioMultipart/.test(compiled) ||
    !compiled.includes('android/speech/SpeechRecognizer') || /text.length >/.test(speech)) throw Error('system-only static scope failure');
const apk = read(`${dir}/apk-verification.json`);
const apkPath = '.build/voice-system-choice-2026-10-16/wallet-system-voice.apk';
if (apk.result !== 'passed' || apk.sourceFreshness.result !== 'passed' || rawHash(apkPath) !== apk.sha256) throw Error('APK binding failed');
const adb = fs.readFileSync(`${dir}/adb-state.raw.txt`, 'utf8');
const closure = {
  batch: 'VOICE-SYSTEM-CHOICE-20261016', timestamp: new Date().toISOString(),
  status: 'system_only_source_and_apk_saved_device_pending',
  decision: read(`${dir}/user-decision.json`), sources: before.map((p) => bind(p.path)),
  unchangedAgentSources: preserved, unchangedAgentSourceCount: preserved.length,
  separatelyReviewed: { paths: separatelyReviewed, evidence: 'docs/progress/evidence/native-recovery-full-2026-10-16/manifest-revisions.json' },
  preimages: before, manifest: read(`${dir}/manifest-revisions.json`),
  apk: { path: apkPath, sha256: apk.sha256, verification: `${dir}/apk-verification.json`, installed: false },
  nativeClasses: { path: 'native/ai-access/android/build/intermediates/aar_main_jar/release/syncReleaseLibJars/classes.jar',
    sha256: rawHash('native/ai-access/android/build/intermediates/aar_main_jar/release/syncReleaseLibJars/classes.jar'),
    disassembly: `${dir}/native-speech-bytecode.raw.txt`,
    scope: 'compiled WalletSpeechModule references system recognizer and has no API/config/recorder implementation; static proof, not device behavior' },
  passed: ['TypeScript noEmit', 'affected ESLint and Prettier', 'Android ARM64 offline preview build',
    'preview signer/Hermes/JS and resources source receipt', 'system-only source and compiled module scope audit',
    'unchanged Agent/chat/config sources matched previous evidence'],
  unchangedController: { source: bind('packages/wallet-ui/src/holdToTalk.ts'),
    priorEvidence: 'docs/progress/evidence/agent-api-voice-2026-10-15/hold-tests.raw.txt', rerun: false,
    behavior: 'release to editable draft; early silence result remains cancelable until release; permission, timeout and late cancellation preserved' },
  currentDevice: adb.includes('11785d69') && adb.includes('offline') ? '11785d69 offline' : 'see raw ADB state',
  deviceOperations: 'none; no install, audio, API call, config/credential read or write, data clear, PIN or authentication change',
  review: { selfReview: 'system service availability, native finite session IDs, release/cleanup/background/late-result rejection and no API fallback inspected',
    independentEngineering: 'not_run', professional: 'not_run' },
  notRun: ['physical keyboard/page/footer/provider final interaction', 'system recognition positive path on phone',
    'new APK installation', 'actual selected model/tool/Agent persistence restart', 'iOS', 'independent and professional review'],
  preservedData: 'existing chat/voice/Agent configuration files and aliases not touched; unused API voice helpers/history retained without reachable speech entry',
  softwareVersion: '0.0.1', milestoneCompleted: false, productionFundingEnabled: false
};
save(`${dir}/closure.json`, closure);
save(`${dir}/handoff.json`, {
  batch: closure.batch, status: closure.status, closure: `${dir}/closure.json`, apk: closure.apk,
  decision: closure.decision.answer, device: closure.currentDevice,
  next: ['verify ADB before any physical action; no repeated USB question',
    'normal same-UID update preserving existing config/data when device is available and authorized',
    'then verify keyboard/page, all model-provider/settings views, footer safe area and actual system service',
    'native recovery host/CSPRNG/JNI/noBackup/AEAD identity and authenticated create/import remain next prerequisites'],
  notRun: closure.notRun, noMilestoneTag: true
});
console.log(JSON.stringify({ status: closure.status, unchangedAgentSources: preserved.length, apk: apk.sha256 }));
