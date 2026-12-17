const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const base='docs/progress/collaboration/node-infra/reviews/custody-publication-cross-author-20261016',build='.build/collaboration/node-infra/custody-publication-cross-author-20261016';
const dir=base+'/probe-sources',classes=build+'/classes',sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
if(fs.existsSync(base+'/probe-result.json'))throw Error('probe already recorded');
const sources={
'android/content/pm/ApplicationInfo.java':`package android.content.pm; public final class ApplicationInfo { public int uid=10001; }`,
'android/content/Context.java':`package android.content; import java.io.File; import android.content.pm.ApplicationInfo; public class Context { private final File data; public Context(File f){data=f.getAbsoluteFile();} public boolean isDeviceProtectedStorage(){return false;} public Context getApplicationContext(){return this;} public ApplicationInfo getApplicationInfo(){return new ApplicationInfo();} public File getDataDir(){return data;} public File getNoBackupFilesDir(){return new File(data,"no_backup");} }`,
'android/os/Looper.java':`package android.os; public final class Looper { private static final Looper MAIN=new Looper(); public static Looper myLooper(){return null;} public static Looper getMainLooper(){return MAIN;} }`,
'android/os/Process.java':`package android.os; public final class Process { public static int myUid(){return 10001;} }`,
'android/hardware/biometrics/BiometricPrompt.java':`package android.hardware.biometrics; public final class BiometricPrompt { public static final class CryptoObject{} public static final class AuthenticationResult{} }`,
'com/superfast/walletcustody/VaultAeadOperation.java':`package com.superfast.walletcustody; final class VaultAeadOperation { static final class Failure extends Exception{} }`,
'com/superfast/walletcustody/AndroidVaultAead.java':`package com.superfast.walletcustody; import android.hardware.biometrics.BiometricPrompt; final class AndroidVaultAead { void cancel(){} BiometricPrompt.CryptoObject cryptoObject(){return new BiometricPrompt.CryptoObject();} }`,
'com/superfast/walletcustody/AndroidVaultKeys.java':`package com.superfast.walletcustody; import android.content.Context; import android.hardware.biometrics.BiometricPrompt; final class AndroidVaultKeys { static final class Failure extends Exception{} AndroidVaultKeys(Context c){} KeyHandle open(byte[] id)throws Failure{return new KeyHandle();} KeyHandle create(byte[] id)throws Failure{return new KeyHandle();} static final class KeyHandle { PreparedOperation prepareEncrypt()throws Failure{return new PreparedOperation();} PreparedOperation prepareDecrypt(byte[] nonce)throws Failure{return new PreparedOperation();} } static final class PreparedOperation { byte[] nonce(){return new byte[12];} void cancel(){} BiometricPrompt.CryptoObject cryptoObject(){return new BiometricPrompt.CryptoObject();} AndroidVaultAead bind(byte[] a,byte[] b,long ttl)throws VaultAeadOperation.Failure{return new AndroidVaultAead();} } }`,
'com/superfast/walletcustody/Boundary.java':`package com.superfast.walletcustody;
import java.lang.reflect.Constructor; import android.hardware.biometrics.BiometricPrompt;
public final class Boundary {
 static long next; static int publishes;
 public static long nativeBegin(){return ++next;}
 public static void nativeCancel(long id){}
 public static Object nativePrepareDraft(long id){try{Class<?> c=Class.forName("com.superfast.walletcustody.NativeVaultHost$DraftPlan");Constructor<?> k=c.getDeclaredConstructor(long.class,byte[].class,byte[].class);k.setAccessible(true);byte[] wallet=new byte[16];wallet[0]=(byte)id;return k.newInstance(id,wallet,new byte[121]);}catch(Exception e){throw new IllegalStateException(e);}}
 public static int nativeBindDraft(long id,byte[] nonce){return 0;}
 public static int nativePublishDraft(String path,long id,AndroidVaultKeys.PreparedOperation op,BiometricPrompt.AuthenticationResult auth){++publishes;return publishes==1?VaultPublicationResult.packed(VaultPublicationResult.UNKNOWN,VaultPublicationResult.WRITE_UNKNOWN):VaultPublicationResult.packed(VaultPublicationResult.DURABLE,0);}
}
`,
'com/superfast/walletcustody/PendingDraftProbe.java':`package com.superfast.walletcustody;
import android.content.Context; import android.hardware.biometrics.BiometricPrompt; import java.io.File; import java.io.IOException; import java.lang.reflect.Field;
public final class PendingDraftProbe {
 public static void main(String[] args)throws Exception{
  // Simulate successful library loading only. No controller policy/attempt fields are altered.
  Field loaded=NativeVaultHost.class.getDeclaredField("libraryReady");loaded.setAccessible(true);loaded.setBoolean(null,true);
  NativeVaultHost host=new NativeVaultHost(new Context(new File(args[0])));
  NativeVaultHost.CreateAttempt a=host.prepareCreatePrecursor(),b=host.prepareCreatePrecursor();
  VaultPublicationResult first=a.complete(new BiometricPrompt.AuthenticationResult());
  if(first.outcome()!=VaultPublicationResult.UNKNOWN||!first.requiresObservation())throw new AssertionError("first boundary must be unknown");
  boolean freshBlocked=false;try{host.prepareCreatePrecursor();}catch(IOException e){freshBlocked="OUTCOME_REVIEW_REQUIRED".equals(e.getMessage());}
  if(!freshBlocked)throw new AssertionError("positive control did not stop new preparation");
  VaultPublicationResult second=b.complete(new BiometricPrompt.AuthenticationResult());
  if(second.outcome()!=VaultPublicationResult.DURABLE||second.publishedIdentity()==null||Boundary.publishes!=2)throw new AssertionError("counterexample not reproduced");
  host.close();System.out.println("REPRODUCED: A UNKNOWN stops fresh preparation; previously ready B still calls publication and returns DURABLE identity. boundary_publications=2; one counterexample plus stop positive control; JDK policy probe only, no Android/auth/native IO proof.");
 }
}
`,
'TransformNativeBoundary.java':`import java.nio.file.*;import java.util.*;import jdk.internal.org.objectweb.asm.*;
public final class TransformNativeBoundary {
 public static void main(String[]args)throws Exception{Path file=Paths.get(args[0]);byte[] original=Files.readAllBytes(file);ClassReader reader=new ClassReader(original);ClassWriter writer=new ClassWriter(ClassWriter.COMPUTE_MAXS);Set<String> targets=Set.of("nativeBegin","nativeCancel","nativePrepareDraft","nativeBindDraft","nativePublishDraft");List<String> changed=new ArrayList<>();
 reader.accept(new ClassVisitor(Opcodes.ASM8,writer){@Override public MethodVisitor visitMethod(int access,String name,String descriptor,String signature,String[] exceptions){if((access&Opcodes.ACC_NATIVE)==0||!targets.contains(name))return super.visitMethod(access,name,descriptor,signature,exceptions);changed.add(name+descriptor);MethodVisitor mv=super.visitMethod(access&~Opcodes.ACC_NATIVE,name,descriptor,signature,exceptions);mv.visitCode();int slot=0;for(Type t:Type.getArgumentTypes(descriptor)){mv.visitVarInsn(t.getOpcode(Opcodes.ILOAD),slot);slot+=t.getSize();}String called=name.equals("nativePrepareDraft")?"(J)Ljava/lang/Object;":descriptor;mv.visitMethodInsn(Opcodes.INVOKESTATIC,"com/superfast/walletcustody/Boundary",name,called,false);Type ret=Type.getReturnType(descriptor);if(name.equals("nativePrepareDraft"))mv.visitTypeInsn(Opcodes.CHECKCAST,ret.getInternalName());mv.visitInsn(ret.getOpcode(Opcodes.IRETURN));mv.visitMaxs(0,0);mv.visitEnd();return null;}},0);
 if(changed.size()!=5)throw new AssertionError("native boundary target count");Files.write(file,writer.toByteArray());for(String m:changed)System.out.println("fixture-native-boundary "+m);
 }
}
`
};
for(const [p,s]of Object.entries(sources)){fs.mkdirSync(path.dirname(dir+'/'+p),{recursive:true});fs.writeFileSync(dir+'/'+p,s+'\n');}
fs.mkdirSync(classes,{recursive:true});const java='D:/SoftwareSpace/JAVA/java21/jdk21/bin/java.exe',javac='D:/SoftwareSpace/JAVA/java21/jdk21/bin/javac.exe',commands=[];
function run(name,program,args){const r=cp.spawnSync(program,args,{encoding:'utf8',windowsHide:true,maxBuffer:4*1024*1024});const out=base+'/'+name+'.stdout.raw.txt',err=base+'/'+name+'.stderr.raw.txt';fs.writeFileSync(out,r.stdout??'');fs.writeFileSync(err,r.stderr??'');commands.push({name,program,args,exitCode:r.status,stdout:out,stderr:err});fs.writeFileSync(base+'/probe-commands.json',JSON.stringify(commands,null,2)+'\n');if(r.status!==0)throw Error(name+': '+r.stderr);return r.stdout;}
run('probe-jdk-version',java,['-version']);
const originalFiles=['NativeVaultHost.java','VaultPublicationResult.java'].map(x=>base+'/locked-source/native/wallet-custody/android/src/main/java/com/superfast/walletcustody/'+x);
const fixtureSources=Object.keys(sources).map(p=>dir+'/'+p);
run('probe-compile',javac,['--add-exports','java.base/jdk.internal.org.objectweb.asm=ALL-UNNAMED','-d',classes,...fixtureSources,...originalFiles]);
const host=classes+'/com/superfast/walletcustody/NativeVaultHost.class',unmodifiedHash=sha(host);fs.copyFileSync(host,build+'/NativeVaultHost.original.class');
run('probe-bind-native-fixture',java,['--add-exports','java.base/jdk.internal.org.objectweb.asm=ALL-UNNAMED','-cp',classes,'TransformNativeBoundary',host]);
const output=run('probe-execute',java,['-cp',classes,'com.superfast.walletcustody.PendingDraftProbe',path.resolve(build+'/virtual-app-context')]);
if(!output.startsWith('REPRODUCED:'))throw Error('counterexample missing');
const manifest=[...originalFiles,...fixtureSources].map(p=>({path:p,bytes:fs.statSync(p).size,rawSha256:sha(p)}));
fs.writeFileSync(base+'/probe-result.json',JSON.stringify({at:new Date().toISOString(),result:'reproduced_policy_counterexample',counterexamples:1,positiveControls:1,commands,productionSources:originalFiles,source:manifest,originalClassSha256:unmodifiedHash,fixtureClassSha256:sha(host),onlyTransformedMethods:['nativeBegin','nativeCancel','nativePrepareDraft','nativeBindDraft','nativePublishDraft'],controllerMethodsModified:false,libraryReadySimulated:true,realAndroidAuth:false,realNativeIO:false,secretsUsed:false,scope:'Exact production controller/result source; five JNI native declarations replaced with public deterministic boundary fixture. Context/key classes are test doubles. No controller stop/attempt/result field manipulation.'},null,2)+'\n');
console.log(JSON.stringify({result:'reproduced',counterexamples:1,positiveControl:1,controllerSourceUnmodified:true,androidOrDiskProof:false}));
