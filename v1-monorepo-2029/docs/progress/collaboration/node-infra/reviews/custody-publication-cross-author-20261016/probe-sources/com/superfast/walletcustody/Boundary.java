package com.superfast.walletcustody;
import java.lang.reflect.Constructor; import android.hardware.biometrics.BiometricPrompt;
public final class Boundary {
 static long next; static int publishes;
 public static long nativeBegin(){return ++next;}
 public static void nativeCancel(long id){}
 public static Object nativePrepareDraft(long id){try{Class<?> c=Class.forName("com.superfast.walletcustody.NativeVaultHost$DraftPlan");Constructor<?> k=c.getDeclaredConstructor(long.class,byte[].class,byte[].class);k.setAccessible(true);byte[] wallet=new byte[16];wallet[0]=(byte)id;return k.newInstance(id,wallet,new byte[121]);}catch(Exception e){throw new IllegalStateException(e);}}
 public static int nativeBindDraft(long id,byte[] nonce){return 0;}
 public static int nativePublishDraft(String path,long id,AndroidVaultKeys.PreparedOperation op,BiometricPrompt.AuthenticationResult auth){++publishes;return publishes==1?VaultPublicationResult.packed(VaultPublicationResult.UNKNOWN,VaultPublicationResult.WRITE_UNKNOWN):VaultPublicationResult.packed(VaultPublicationResult.DURABLE,0);}
}

