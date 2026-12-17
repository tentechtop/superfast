package com.superfast.walletcustody;
import android.content.Context;
import android.hardware.biometrics.BiometricPrompt;
import java.io.File;
import java.io.IOException;
import java.lang.reflect.Field;
import java.util.concurrent.*;
public final class PublicationStopTest {
  static int groups,checks;
  static void check(boolean value){++checks;if(!value)throw new AssertionError("stop check="+checks);}
  static BiometricPrompt.AuthenticationResult auth(){return new BiometricPrompt.AuthenticationResult();}
  static void newBlocked(NativeVaultHost host)throws Exception{boolean blocked=false;try{host.prepareCreatePrecursor();}catch(IOException failure){blocked="OUTCOME_REVIEW_REQUIRED".equals(failure.getMessage());}check(blocked);}
  public static void main(String[]args)throws Exception{
    Field loaded=NativeVaultHost.class.getDeclaredField("libraryReady");loaded.setAccessible(true);loaded.setBoolean(null,true);
    ExecutorService pool=Executors.newCachedThreadPool(r->{Thread t=new Thread(r);t.setDaemon(true);return t;});
    try{
      for(int outcome:new int[]{VaultPublicationResult.UNKNOWN,VaultPublicationResult.DURABLE_REVOKED}){
        Boundary.reset(outcome,false);NativeVaultHost host=new NativeVaultHost(new Context(new File(args[0])));
        NativeVaultHost.CreateAttempt a=host.prepareCreatePrecursor(),b=host.prepareCreatePrecursor();
        VaultPublicationResult first=a.complete(auth());check(first.requiresObservation());newBlocked(host);
        boolean refused=false;try{b.complete(auth());}catch(IOException failure){refused=true;}check(refused&&Boundary.publishes.get()==1&&Boundary.cancelled.contains(2L));host.close();++groups;
        // Real concurrent complete/stop/close while a fixture native IO is blocked.
        Boundary.reset(outcome,true);host=new NativeVaultHost(new Context(new File(args[0])));
        a=host.prepareCreatePrecursor();b=host.prepareCreatePrecursor();
        final NativeVaultHost.CreateAttempt running=b;Future<VaultPublicationResult> pending=pool.submit(()->running.complete(auth()));
        check(Boundary.entered.await(2,TimeUnit.SECONDS));
        final NativeVaultHost.CreateAttempt stopping=a;Future<VaultPublicationResult> stopped=pool.submit(()->stopping.complete(auth()));
        first=stopped.get(2,TimeUnit.SECONDS);check(first.requiresObservation());newBlocked(host);check(Boundary.cancelled.contains(2L));
        NativeVaultHost closing=host;pool.submit(closing::close).get(2,TimeUnit.SECONDS); // no long IO lock held.
        Boundary.release.countDown();VaultPublicationResult late=pending.get(2,TimeUnit.SECONDS);
        check(late.outcome()==VaultPublicationResult.DURABLE_REVOKED&&late.durableObserved()&&late.publishedIdentity()==null&&late.requiresObservation());
        check(Boundary.publishes.get()==2);++groups;
      }
    }finally{Boundary.release.countDown();pool.shutdownNow();}
    System.out.println("PASS F001 corrected actual controller: groups="+groups+" checks="+checks+"; UNKNOWN/DURABLE_REVOKED stop old ready B/new prepare; concurrent entered IO facts and fast close retained. Five-JNI JDK fixtures only, no Android auth/disk proof.");
  }
}
