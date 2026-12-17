package com.superfast.walletcustody;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

public final class PublicationPublicTest {
  private static int checks;
  private static void check(boolean value) { ++checks; if (!value) throw new AssertionError(); }
  private static VaultPublicationResult result(int outcome, int code) {
    VaultPublicationResult r = new VaultPublicationResult(new byte[16], new byte[121]);
    r.finish(VaultPublicationResult.packed(outcome, code)); return r;
  }
  public static void main(String[] args) throws Exception {
    VaultPublicationResult r = result(1, 0); check(r.durableObserved() && r.publishedIdentity().length == 121 && r.errorCode() == null);
    byte[] identity = r.publishedIdentity(); identity[0] = 9; check(r.publishedIdentity()[0] == 0);
    try { r.finish(VaultPublicationResult.packed(3, 17)); throw new AssertionError(); } catch (IllegalStateException expected) { check("USED".equals(expected.getMessage())); }
    r = result(2, 16); check(!r.durableObserved() && r.publishedIdentity() == null && "CONFLICT".equals(r.errorCode()));
    r = result(3, 17); check(r.requiresObservation() && !r.durableObserved() && "WRITE_UNKNOWN".equals(r.errorCode()));
    r = result(4, 6); check(r.requiresObservation() && r.durableObserved() && r.publishedIdentity() == null);
    r = result(0, 10); check(!r.durableObserved() && !r.requiresObservation() && "AUTH".equals(r.errorCode()));
    r = result(0, 0); check(r.requiresObservation() && "STORAGE".equals(r.errorCode()));
    r = result(1, 255); check(r.requiresObservation() && r.publishedIdentity() == null);
    int revoked = VaultPublicationResult.ownerRevoked(VaultPublicationResult.packed(1, 0));
    r = new VaultPublicationResult(new byte[16], new byte[121]); r.finish(revoked); check(r.outcome() == 4 && "CANCELLED".equals(r.errorCode()));
    check(VaultPublicationResult.ownerRevoked(VaultPublicationResult.packed(3,17)) == VaultPublicationResult.packed(3,17));
    check("STORAGE".equals(VaultPublicationResult.codeName(18)) && "WRITE_UNKNOWN".equals(VaultPublicationResult.codeName(17)));
    // A provider can wait without owning plaintext; only the authenticated worker binds
    // a public fixture payload into the existing one-attempt AEAD operation.
    byte[] blob = Files.readAllBytes(Paths.get(args[0])), aad = Arrays.copyOf(blob, 165);
    byte[] expected = Arrays.copyOfRange(blob, 165, blob.length), key = new byte[32]; Arrays.fill(key, (byte)0x42);
    Cipher decoder = Cipher.getInstance("AES/GCM/NoPadding"); decoder.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key,"AES"), new GCMParameterSpec(128,new byte[12])); decoder.updateAAD(aad); byte[] publicPlain = decoder.doFinal(expected);
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key,"AES"), new GCMParameterSpec(128,new byte[12]));
    Thread.sleep(15); // No VaultAeadOperation/payload clone exists during this wait.
    VaultAeadOperation op = new VaultAeadOperation(cipher,aad,publicPlain,false,()->System.nanoTime()/1000000,120000);
    byte[] encrypted = op.completeBound(cipher,aad,publicPlain); check(Arrays.equals(encrypted,expected));
    try { op.completeBound(cipher,aad,publicPlain); throw new AssertionError(); } catch (VaultAeadOperation.Failure f) { check(f.code == VaultAeadOperation.Code.USED); }
    Arrays.fill(publicPlain,(byte)0); Arrays.fill(key,(byte)0);
    System.out.println("PASS publication outcome and deferred AEAD: checks=" + checks + "; public JDK only, no Android AuthenticationResult/backup approval");
  }
}
