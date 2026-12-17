package com.superfast.walletcustody;
import java.lang.reflect.Constructor;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import android.hardware.biometrics.BiometricPrompt;
/** Public fixture for exactly the existing five JNI declarations, not a real key/disk/auth provider. */
public final class Boundary {
  static long next;
  static final AtomicInteger publishes=new AtomicInteger();
  static final Set<Long> cancelled=ConcurrentHashMap.newKeySet();
  static volatile int outcome;
  static volatile boolean competing;
  static volatile CountDownLatch entered,release;
  static void reset(int result,boolean race){next=0;publishes.set(0);cancelled.clear();outcome=result;competing=race;entered=new CountDownLatch(1);release=new CountDownLatch(1);}
  public static synchronized long nativeBegin(){return ++next;}
  public static void nativeCancel(long id){cancelled.add(id);}
  public static Object nativePrepareDraft(long id){try{Class<?> c=Class.forName("com.superfast.walletcustody.NativeVaultHost$DraftPlan");Constructor<?> k=c.getDeclaredConstructor(long.class,byte[].class,byte[].class);k.setAccessible(true);byte[] wallet=new byte[16];wallet[0]=(byte)id;return k.newInstance(id,wallet,new byte[121]);}catch(Exception e){throw new IllegalStateException(e);}}
  public static int nativeBindDraft(long id,byte[] nonce){return 0;}
  public static int nativePublishDraft(String path,long id,AndroidVaultKeys.PreparedOperation op,BiometricPrompt.AuthenticationResult auth){
    publishes.incrementAndGet();
    if(id==2&&competing){entered.countDown();try{if(!release.await(5,TimeUnit.SECONDS))throw new AssertionError("fixture IO deadlock");}catch(InterruptedException e){throw new AssertionError(e);}}
    if(id==1)return VaultPublicationResult.packed(outcome,outcome==VaultPublicationResult.UNKNOWN?VaultPublicationResult.WRITE_UNKNOWN:VaultPublicationResult.CANCELLED);
    return VaultPublicationResult.packed(VaultPublicationResult.DURABLE,0);
  }
}
