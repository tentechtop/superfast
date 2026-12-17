package com.superfast.walletcustody;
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

