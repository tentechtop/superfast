package com.superfast.walletcustody;

import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Arrays;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** Public synthetic bytes only. A software Cipher never stands for device authentication. */
public final class VaultAeadPublicTest {
  private static int passed;
  private static int assertions;

  interface Checked {
    void run() throws Exception;
  }

  static final class Time implements VaultAeadOperation.Clock {
    long value = 100;
    @Override public long now() { return value; }
  }

  private static void check(boolean value) {
    ++assertions;
    if (!value) { throw new AssertionError(); }
  }

  private static void expect(VaultAeadOperation.Code code, Checked work) throws Exception {
    try {
      work.run();
      throw new AssertionError("Expected fixed failure: " + code);
    } catch (VaultAeadOperation.Failure failure) {
      check(failure.code == code && code.name().equals(failure.getMessage())
          && failure.getCause() == null);
    }
  }

  private static Cipher cipher(boolean decrypt) throws Exception {
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    // Fixed public key/nonce are fixtures only; production AndroidVaultKeys supplies its own nonce.
    cipher.init(decrypt ? Cipher.DECRYPT_MODE : Cipher.ENCRYPT_MODE,
        new SecretKeySpec(new byte[32], "AES"), new GCMParameterSpec(128, new byte[12]));
    return cipher;
  }

  private static byte[] aad(int ciphertextLength) {
    byte[] aad = new byte[165];
    byte[] magic = new byte[] {83, 70, 86, 65, 85, 76, 84, 49};
    System.arraycopy(magic, 0, aad, 0, 8);
    aad[8] = 1; aad[10] = 1; aad[12] = 1; aad[28] = 1; aad[64] = 4;
    for (int i = 0; i < 4; ++i) { aad[149 + i] = (byte) (ciphertextLength >>> (8 * i)); }
    return aad;
  }

  private static byte[] publicInput(int size) {
    byte[] input = new byte[size];
    for (int i = 0; i < size; ++i) { input[i] = (byte) (i * 17 + 3); }
    return input;
  }

  private static VaultAeadOperation operation(Cipher cipher, byte[] aad, byte[] input,
      boolean decrypt, Time time) throws Exception {
    return new VaultAeadOperation(cipher, aad, input, decrypt, time, 10);
  }

  private static byte[] owned(VaultAeadOperation op, String fieldName) throws Exception {
    Field field = VaultAeadOperation.class.getDeclaredField(fieldName);
    field.setAccessible(true);
    return (byte[]) field.get(op);
  }

  private static void zero(byte[] data) {
    check(data != null);
    for (byte value : data) { check(value == 0); }
  }

  public static void main(String[] arguments) throws Exception {
    check(arguments.length == 1);
    String fixtureDir = arguments[0];
    for (int size : new int[] {1, 32, 4096}) {
      byte[] input = publicInput(size);
      byte[] header = aad(size + 16);
      byte[] expected = Files.readAllBytes(Paths.get(fixtureDir, size + ".bin"));
      Cipher enc = cipher(false);
      VaultAeadOperation encrypt = operation(enc, header, input, false, new Time());
      byte[] internalInput = owned(encrypt, "input");
      byte[] internalAad = owned(encrypt, "aad");
      Arrays.fill(input, (byte) 99);
      Arrays.fill(header, (byte) 99);
      byte[] encrypted = encrypt.complete(enc);
      check(Arrays.equals(expected, encrypted));
      zero(internalInput); zero(internalAad);
      expect(VaultAeadOperation.Code.USED, () -> encrypt.complete(enc));
      Cipher dec = cipher(true);
      VaultAeadOperation decrypt = operation(dec, aad(size + 16), encrypted, true, new Time());
      check(Arrays.equals(publicInput(size), decrypt.complete(dec)));
      ++passed;
    }
    byte[] ciphertext = Files.readAllBytes(Paths.get(fixtureDir, "32.bin"));
    for (int i = 0; i < 165; ++i) {
      byte[] header = aad(ciphertext.length);
      header[i] ^= 1;
      Cipher dec = cipher(true);
      if (i >= 149) {
        expect(VaultAeadOperation.Code.AAD_BINDING,
            () -> operation(dec, header, ciphertext, true, new Time()));
      } else {
        VaultAeadOperation work = operation(dec, header, ciphertext, true, new Time());
        expect(VaultAeadOperation.Code.CRYPTO, () -> work.complete(dec));
        expect(VaultAeadOperation.Code.USED, () -> work.complete(dec));
      }
    }
    ++passed;
    for (int i = 0; i < ciphertext.length; ++i) {
      byte[] altered = ciphertext.clone(); altered[i] ^= 1;
      Cipher dec = cipher(true);
      VaultAeadOperation work = operation(dec, aad(altered.length), altered, true, new Time());
      byte[] internal = owned(work, "input");
      expect(VaultAeadOperation.Code.CRYPTO, () -> work.complete(dec));
      zero(internal);
      expect(VaultAeadOperation.Code.USED, () -> work.complete(dec));
    }
    ++passed;
    {
      Cipher enc = cipher(false);
      VaultAeadOperation work = operation(enc, aad(48), publicInput(32), false, new Time());
      Cipher other = cipher(false);
      expect(VaultAeadOperation.Code.AUTH_CONTEXT, () -> work.complete(other));
      expect(VaultAeadOperation.Code.USED, () -> work.complete(enc));
      ++passed;
    }
    {
      Cipher enc = cipher(false);
      VaultAeadOperation work = operation(enc, aad(48), publicInput(32), false, new Time());
      expect(VaultAeadOperation.Code.AUTH_CONTEXT, () -> work.complete(null));
      expect(VaultAeadOperation.Code.USED, () -> work.complete(enc));
      ++passed;
    }
    {
      Cipher enc = cipher(false);
      VaultAeadOperation work = operation(enc, aad(48), publicInput(32), false, new Time());
      byte[] input = owned(work, "input"); byte[] header = owned(work, "aad");
      work.cancel(); work.cancel(); zero(input); zero(header);
      expect(VaultAeadOperation.Code.USED, () -> work.complete(enc));
      ++passed;
    }
    for (long now : new long[] {99, 110, 111}) {
      Time time = new Time(); Cipher enc = cipher(false);
      VaultAeadOperation work = operation(enc, aad(48), publicInput(32), false, time);
      time.value = now;
      expect(now < 100 ? VaultAeadOperation.Code.CLOCK : VaultAeadOperation.Code.EXPIRED,
          () -> work.complete(enc));
      expect(VaultAeadOperation.Code.USED, () -> work.complete(enc));
    }
    ++passed;
    for (final long finish : new long[] {100, 110}) {
      Cipher enc = cipher(false);
      VaultAeadOperation.Clock clock = new VaultAeadOperation.Clock() {
        int count;
        @Override public long now() { return ++count == 1 ? 100 : count == 2 ? 101 : finish; }
      };
      VaultAeadOperation work = new VaultAeadOperation(enc, aad(48), publicInput(32), false, clock, 10);
      expect(finish == 100 ? VaultAeadOperation.Code.CLOCK : VaultAeadOperation.Code.EXPIRED,
          () -> work.complete(enc));
      expect(VaultAeadOperation.Code.USED, () -> work.complete(enc));
    }
    ++passed;
    {
      Cipher enc = cipher(false);
      expect(VaultAeadOperation.Code.INPUT,
          () -> operation(enc, new byte[164], publicInput(32), false, new Time()));
      for (int size : new int[] {0, 4097}) {
        expect(VaultAeadOperation.Code.INPUT,
            () -> operation(enc, aad(size + 16), new byte[size], false, new Time()));
      }
      for (int size : new int[] {16, 4113}) {
        expect(VaultAeadOperation.Code.INPUT,
            () -> operation(enc, aad(size), new byte[size], true, new Time()));
      }
      for (long ttl : new long[] {0, -1, 120001}) {
        expect(VaultAeadOperation.Code.INPUT,
            () -> new VaultAeadOperation(enc, aad(48), publicInput(32), false, new Time(), ttl));
      }
      for (long now : new long[] {-1, Long.MAX_VALUE - 5}) {
        Time time = new Time(); time.value = now;
        expect(VaultAeadOperation.Code.CLOCK,
            () -> operation(enc, aad(48), publicInput(32), false, time));
      }
      ++passed;
    }
    {
      Cipher enc = cipher(false);
      VaultAeadOperation.Clock badClock = () -> { throw new IllegalStateException(); };
      expect(VaultAeadOperation.Code.CLOCK,
          () -> new VaultAeadOperation(enc, aad(48), publicInput(32), false, badClock, 10));
      ++passed;
    }
    {
      Cipher enc = cipher(false);
      VaultAeadOperation.Clock clock = new VaultAeadOperation.Clock() {
        int count;
        @Override public long now() {
          if (++count > 1) { throw new IllegalStateException(); }
          return 100;
        }
      };
      VaultAeadOperation work = new VaultAeadOperation(enc, aad(48), publicInput(32), false, clock, 10);
      byte[] input = owned(work, "input");
      expect(VaultAeadOperation.Code.CLOCK, () -> work.complete(enc)); zero(input);
      expect(VaultAeadOperation.Code.USED, () -> work.complete(enc));
      ++passed;
    }
    {
      Cipher enc = cipher(false);
      VaultAeadOperation work = operation(enc, aad(48), publicInput(32), false, new Time());
      AtomicInteger completed = new AtomicInteger(); AtomicInteger used = new AtomicInteger();
      AtomicInteger errors = new AtomicInteger();
      CountDownLatch start = new CountDownLatch(1);
      Runnable job = () -> {
        try { start.await(); work.complete(enc); completed.incrementAndGet(); }
        catch (VaultAeadOperation.Failure failure) {
          if (failure.code == VaultAeadOperation.Code.USED) { used.incrementAndGet(); }
          else { errors.incrementAndGet(); }
        } catch (Exception failure) { errors.incrementAndGet(); }
      };
      Thread first = new Thread(job); Thread second = new Thread(job);
      first.start(); second.start(); start.countDown(); first.join(); second.join();
      check(completed.get() == 1 && used.get() == 1 && errors.get() == 0);
      ++passed;
    }
    System.out.println("SUPERFAST_VAULT_AEAD_RESULT:{\"passedGroups\":" + passed
        + ",\"assertions\":" + assertions + ",\"softwareCipherOnly\":true,"
        + "\"deviceAuthenticationVerified\":false,\"fundsAuthorized\":false}");
  }
}
