package com.superfast.walletcustody;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.KeyguardManager;
import android.content.Context;
import android.hardware.biometrics.BiometricManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Process;
import android.os.Looper;
import org.json.JSONObject;

/** Runs in the signed wallet target's actual UID. Never reads wallet or API files. */
public final class WalletCustodyInstrumentation extends Instrumentation {
  /** Read-only fallback. Reports shell provenance; never counts as target APP UID. */
  @SuppressWarnings("deprecation")
  public static void main(String[] arguments) throws Exception {
    if (Looper.myLooper() == null) {
      Looper.prepareMainLooper();
    }
    Class<?> threadClass = Class.forName("android.app.ActivityThread");
    Object thread = threadClass.getMethod("systemMain").invoke(null);
    Context context = (Context) threadClass.getMethod("getSystemContext").invoke(thread);
    JSONObject facts = new JSONObject();
    facts.put("format", "superfast.custody-shell-capability.v1");
    facts.put("uid", Process.myUid());
    facts.put("api", Build.VERSION.SDK_INT);
    boolean secure = ((KeyguardManager)
        context.getSystemService(Context.KEYGUARD_SERVICE)).isDeviceSecure();
    facts.put("deviceSecure", secure);
    facts.put("appUidVerified", false);
    facts.put("keyCreated", false);
    facts.put("authenticated", false);
    facts.put("fundsAuthorized", false);
    // Only exercise refusal. A secure device is never used to generate a key here.
    if (!secure) {
      byte[] publicId = new byte[16];
      publicId[0] = 84;
      publicId[15] = 21;
      AndroidVaultKeys keys = new AndroidVaultKeys(context);
      try {
        keys.create(publicId);
        throw new AssertionError("Missing device-lock refusal");
      } catch (AndroidVaultKeys.Failure failure) {
        if (failure.code() != AndroidVaultKeys.Code.DEVICE_LOCK_REQUIRED) {
          throw new AssertionError("Unexpected fixed refusal");
        }
        facts.put("createRefusal", failure.code().name());
      }
      try {
        keys.open(publicId);
        throw new AssertionError("Missing device-lock refusal");
      } catch (AndroidVaultKeys.Failure failure) {
        if (failure.code() != AndroidVaultKeys.Code.DEVICE_LOCK_REQUIRED) {
          throw new AssertionError("Unexpected fixed refusal");
        }
        facts.put("openRefusal", failure.code().name());
      }
    }
    System.out.println("SUPERFAST_CUSTODY_CAPABILITY:" + facts);
  }
  @Override
  public void onCreate(Bundle arguments) {
    super.onCreate(arguments);
    start();
  }

  @Override
  public void onStart() {
    Bundle result = new Bundle();
    int status = Activity.RESULT_CANCELED;
    try {
      Context context = getTargetContext();
      JSONObject facts = new JSONObject();
      facts.put("format", "superfast.custody-device.v1");
      facts.put("package", context.getPackageName());
      facts.put("uid", Process.myUid());
      facts.put("packageUid", context.getApplicationInfo().uid);
      facts.put("pid", Process.myPid());
      facts.put("api", Build.VERSION.SDK_INT);
      facts.put("deviceSecure", ((KeyguardManager)
          context.getSystemService(Context.KEYGUARD_SERVICE)).isDeviceSecure());
      if (Build.VERSION.SDK_INT >= 30) {
        BiometricManager manager = context.getSystemService(BiometricManager.class);
        facts.put("strongBiometric", manager.canAuthenticate(
            BiometricManager.Authenticators.BIOMETRIC_STRONG));
        facts.put("credentialOrStrong", manager.canAuthenticate(
            BiometricManager.Authenticators.BIOMETRIC_STRONG
                | BiometricManager.Authenticators.DEVICE_CREDENTIAL));
      }
      facts.put("keyCreated", false);
      facts.put("authenticated", false);
      facts.put("fundsAuthorized", false);
      if (Process.myUid() != context.getApplicationInfo().uid
          || !"com.superfastwallet.preview".equals(context.getPackageName())) {
        throw new IllegalStateException();
      }
      result.putString("facts", facts.toString());
      status = Activity.RESULT_OK;
    } catch (Exception failure) {
      result.putString("error", failure.getClass().getName());
    }
    finish(status, result);
  }
}
