package com.superfast.walletcustody;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

public final class VaultBoundHostPublicTest {
  private static int checks;
  private static void require(boolean value) { ++checks; if (!value) throw new AssertionError(); }
  private static Cipher cipher() throws Exception {
    byte[] key = new byte[32]; Arrays.fill(key, (byte)0x42);
    Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, new byte[12]));
    Arrays.fill(key, (byte)0); return c;
  }
  private static VaultAeadOperation operation(Cipher c, byte[] aad, byte[] input) throws Exception {
    return new VaultAeadOperation(c, aad, input, true, () -> System.nanoTime()/1000000, 120000);
  }
  private static void refused(VaultAeadOperation op, Cipher c, byte[] aad, byte[] input,
      VaultAeadOperation.Code code) throws Exception {
    try { byte[] value = op.completeBound(c, aad, input); Arrays.fill(value, (byte)0); throw new AssertionError(); }
    catch (VaultAeadOperation.Failure failure) { require(failure.code == code); }
    try { op.completeBound(c, aad, input); throw new AssertionError(); }
    catch (VaultAeadOperation.Failure failure) { require(failure.code == VaultAeadOperation.Code.USED); }
  }
  public static void main(String[] args) throws Exception {
    byte[] blob = Files.readAllBytes(Paths.get(args[0]));
    byte[] aad = Arrays.copyOf(blob, 165), input = Arrays.copyOfRange(blob, 165, blob.length);
    Cipher c = cipher(); VaultAeadOperation op = operation(c, aad, input);
    byte[] plain = op.completeBound(c, aad.clone(), input.clone());
    require(plain.length == input.length-16 && plain[0] == 'S' && plain[7] == '1');
    Arrays.fill(plain, (byte)0);
    c = cipher(); op = operation(c, aad, input); byte[] changed = aad.clone(); changed[30] ^= 1;
    refused(op, c, changed, input, VaultAeadOperation.Code.AAD_BINDING);
    c = cipher(); op = operation(c, aad, input); changed = input.clone(); changed[0] ^= 1;
    refused(op, c, aad, changed, VaultAeadOperation.Code.AAD_BINDING);
    c = cipher(); op = operation(c, aad, input);
    refused(op, c, null, input, VaultAeadOperation.Code.AAD_BINDING);
    c = cipher(); op = operation(c, aad, input);
    refused(op, null, aad, input, VaultAeadOperation.Code.AUTH_CONTEXT);
    c = cipher(); op = operation(c, aad, input);
    refused(op, cipher(), aad, input, VaultAeadOperation.Code.AUTH_CONTEXT);
    changed = input.clone(); changed[changed.length-1] ^= 1;
    c = cipher(); op = operation(c, aad, changed);
    refused(op, c, aad, changed, VaultAeadOperation.Code.CRYPTO);
    c = cipher(); byte[] source = input.clone(); op = operation(c, aad, source);
    source[0] ^= 1; plain = op.completeBound(c, aad, input); require(plain[0] == 'S'); Arrays.fill(plain, (byte)0);
    c = cipher(); op = operation(c, aad, input); op.cancel();
    refused(op, c, aad, input, VaultAeadOperation.Code.USED);
    System.out.println("PASS exact native snapshot binding: 9 public JDK groups, checks=" + checks + "; no Android auth/APP UID proof");
  }
}
