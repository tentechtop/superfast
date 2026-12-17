package com.superfast.walletcustody;

import android.content.Context;
import android.os.Looper;
import android.os.Process;
import java.io.File;
import java.io.IOException;
import java.security.KeyStore;
import java.util.Enumeration;

/** Independent public-data observation only. No creation/resume/key read/signing
 * or product registration. Context is framework-owned, never an external path. */
final class CustodyObservation {
  private final Context application;
  private final String dataDirectory;
  CustodyObservation(Context supplied) throws IOException {
    if (supplied == null || supplied.isDeviceProtectedStorage()) throw new IOException("CONTEXT");
    Context app = supplied.getApplicationContext();
    if (app == null || app.isDeviceProtectedStorage() || app.getApplicationInfo().uid != Process.myUid()) throw new IOException("CONTEXT");
    File data = app.getDataDir();
    if (data == null || !data.isAbsolute()) throw new IOException("CONTEXT");
    application = app; dataDirectory = data.getCanonicalPath();
    // getNoBackupFilesDir can create a missing directory. Observation uses the
    // existing-only native resolver instead; no migration/recreation side effect.
  }
  Snapshot observe() throws IOException {
    if (Looper.myLooper() == Looper.getMainLooper()) throw new IOException("THREAD");
    System.loadLibrary("superfast_custody_observation");
    return new Snapshot(nativeObserve(dataDirectory));
  }
  @SuppressWarnings("unused") // private JNI callback: alias metadata only, never key material.
  private long[] keyFacts(byte[] walletId) {
    try {
      AndroidVaultKeys keys = new AndroidVaultKeys(application);
      byte[] prefixId = new byte[16]; prefixId[0] = 1;
      String sample = AndroidVaultKeys.aliasForWallet(prefixId), prefix = sample.substring(0, sample.length() - 32);
      String expected = walletId == null ? null : AndroidVaultKeys.aliasForWallet(walletId);
      boolean exists = walletId != null && keys.exists(walletId);
      KeyStore store = KeyStore.getInstance("AndroidKeyStore"); store.load(null);
      Enumeration<String> aliases = store.aliases(); long unowned = 0;
      while (aliases.hasMoreElements()) {
        String alias = aliases.nextElement();
        if (alias.startsWith(prefix) && !alias.equals(expected)) {
          if (unowned == Long.MAX_VALUE) return null;
          ++unowned;
        }
      }
      return new long[] { exists ? 1 : 0, unowned };
    } catch (Exception failure) { return null; } // Fixed KEYS_UNKNOWN; no platform message/log.
  }
  static final class Snapshot {
    final int code, responsibility, ciphertext;
    final long revision, unownedKeys, unownedFiles;
    final boolean directoryPresent, recordPresent, pendingPresent, cipherPresent, cipherPending, keyKnown, keyExists, guardSynchronized, needsObservation;
    final boolean authenticated = false, backupConfirmed = false, creationComplete = false, fresh = false, fundsAuthorized = false;
    private final byte[] publicRecord;
    Snapshot(byte[] bytes) throws IOException {
      if (bytes == null || bytes.length != 232 || bytes[0]!='C'||bytes[1]!='O'||bytes[2]!='O'||bytes[3]!='B'||bytes[4]!='S'||bytes[5]!='0'||bytes[6]!='1'||bytes[7]!=0) throw new IOException("OBSERVATION");
      code=(int)u(bytes,8,4);long flags=u(bytes,12,4);responsibility=(int)u(bytes,16,4);ciphertext=(int)u(bytes,20,4);
      revision=u(bytes,24,8);unownedKeys=u(bytes,32,8);unownedFiles=u(bytes,40,8);
      if (code<0||code>16||responsibility<0||responsibility>4||ciphertext<0||ciphertext>4||flags>511||revision<0||unownedKeys<0||unownedFiles<0) throw new IOException("OBSERVATION");
      for(int i=225;i<232;++i)if(bytes[i]!=0)throw new IOException("OBSERVATION");
      directoryPresent=(flags&1)!=0;recordPresent=(flags&2)!=0;pendingPresent=(flags&4)!=0;cipherPresent=(flags&8)!=0;cipherPending=(flags&16)!=0;keyKnown=(flags&32)!=0;keyExists=(flags&64)!=0;guardSynchronized=(flags&128)!=0;needsObservation=(flags&256)!=0;
      publicRecord=java.util.Arrays.copyOfRange(bytes,48,225);
    }
    byte[] publicRecordBytes() { return publicRecord.clone(); } // no auth or reusable capability.
    private static long u(byte[] b,int start,int n){long v=0;for(int i=0;i<n;++i)v|=(b[start+i]&255L)<<(8*i);return v;}
  }
  private native byte[] nativeObserve(String frameworkDataDirectory) throws IOException;
}
