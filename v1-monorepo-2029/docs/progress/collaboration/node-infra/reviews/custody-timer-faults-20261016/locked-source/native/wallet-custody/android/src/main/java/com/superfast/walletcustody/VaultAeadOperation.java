package com.superfast.walletcustody;

import java.security.GeneralSecurityException;
import java.util.Arrays;
import javax.crypto.Cipher;

/** Owned one-attempt AEAD work. Not a container parser or funds authorization. */
final class VaultAeadOperation {
  interface Clock {
    long now();
  }

  enum Code {
    INPUT, AAD_BINDING, CLOCK, EXPIRED, USED, AUTH_CONTEXT, CRYPTO
  }

  static final class Failure extends Exception {
    private static final long serialVersionUID = 1L;
    final Code code;

    Failure(Code code) {
      super(code.name(), null);
      this.code = code;
    }
  }

  private Cipher cipher;
  private byte[] aad;
  private byte[] input;
  private final Clock clock;
  private final long started;
  private final long deadline;
  private long lastClock;
  private final int expectedOutputLength;
  private boolean terminal;

  VaultAeadOperation(Cipher cipher, byte[] aad, byte[] input, boolean decrypt,
      Clock clock, long ttlMillis) throws Failure {
    if (cipher == null || clock == null || aad == null || aad.length != 165
        || input == null || input.length < (decrypt ? 17 : 1)
        || input.length > (decrypt ? 4112 : 4096)
        || ttlMillis < 1 || ttlMillis > 120000) {
      throw new Failure(Code.INPUT);
    }
    this.clock = clock;
    started = readClock();
    lastClock = started;
    if (started > Long.MAX_VALUE - ttlMillis) {
      throw new Failure(Code.CLOCK);
    }
    deadline = started + ttlMillis;
    expectedOutputLength = decrypt ? input.length - 16 : input.length + 16;
    byte[] ownedAad = aad.clone();
    try {
      byte[] nonce = cipher.getIV();
      long declared = 0;
      for (int i = 0; i < 4; ++i) {
        declared |= (long) (ownedAad[149 + i] & 255) << (i * 8);
      }
      if (!"AES/GCM/NoPadding".equals(cipher.getAlgorithm())
          || nonce == null || nonce.length != 12
          || declared != (decrypt ? input.length : expectedOutputLength)) {
        throw new Failure(Code.AAD_BINDING);
      }
      for (int i = 0; i < 12; ++i) {
        if (ownedAad[153 + i] != nonce[i]) {
          throw new Failure(Code.AAD_BINDING);
        }
      }
      this.input = input.clone();
      this.aad = ownedAad;
      this.cipher = cipher;
    } catch (Failure failure) {
      Arrays.fill(ownedAad, (byte) 0);
      throw failure;
    } catch (RuntimeException ignored) {
      Arrays.fill(ownedAad, (byte) 0);
      throw new Failure(Code.CRYPTO);
    }
  }

  /** Custody host must authenticate the exact native snapshot, not just any prior Cipher work. */
  synchronized byte[] completeBound(Cipher authenticatedCipher, byte[] expectedAad,
      byte[] expectedInput) throws Failure {
    if (terminal) throw new Failure(Code.USED);
    if (expectedAad == null || expectedInput == null || !Arrays.equals(aad, expectedAad)
        || !Arrays.equals(input, expectedInput)) {
      terminal = true;
      clear();
      throw new Failure(Code.AAD_BINDING);
    }
    return complete(authenticatedCipher);
  }

  synchronized byte[] complete(Cipher authenticatedCipher) throws Failure {
    if (terminal) {
      throw new Failure(Code.USED);
    }
    terminal = true;
    byte[] output = null;
    try {
      checkClock();
      if (authenticatedCipher == null || authenticatedCipher != cipher) {
        throw new Failure(Code.AUTH_CONTEXT);
      }
      cipher.updateAAD(aad);
      output = cipher.doFinal(input);
      checkClock();
      if (output == null || output.length != expectedOutputLength) {
        throw new Failure(Code.CRYPTO);
      }
      byte[] result = output;
      output = null;
      return result;
    } catch (Failure failure) {
      throw failure;
    } catch (GeneralSecurityException | RuntimeException ignored) {
      throw new Failure(Code.CRYPTO);
    } finally {
      if (output != null) {
        Arrays.fill(output, (byte) 0);
      }
      clear();
    }
  }

  synchronized void cancel() {
    terminal = true;
    clear();
  }

  private void clear() {
    if (aad != null) {
      Arrays.fill(aad, (byte) 0);
      aad = null;
    }
    if (input != null) {
      Arrays.fill(input, (byte) 0);
      input = null;
    }
    cipher = null;
  }

  private long readClock() throws Failure {
    try {
      long value = clock.now();
      if (value < 0) {
        throw new Failure(Code.CLOCK);
      }
      return value;
    } catch (RuntimeException ignored) {
      throw new Failure(Code.CLOCK);
    }
  }

  private void checkClock() throws Failure {
    long now = readClock();
    if (now < lastClock) {
      throw new Failure(Code.CLOCK);
    }
    if (now >= deadline) {
      throw new Failure(Code.EXPIRED);
    }
    lastClock = now;
  }
}
