package io.superfast.wallet.android.core;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

/** Versioned bounded binary envelope. All header fields are authenticated as AES-GCM AAD. */
final class WalletVault {
    static final int ITERATIONS = 600_000;
    static final int MAX_BYTES = 4096;
    private static final int HEADER_BYTES = 41;
    private static final byte[] MAGIC = {'S', 'F', 'W', 'V'};
    private WalletVault() {}

    static void checkPassword(char[] password) {
        if (password == null || password.length < 12 || password.length > 128) throw new IllegalArgumentException("钱包密码须为 12 至 128 个字符");
    }

    private static byte[] key(char[] password, byte[] salt) throws GeneralSecurityException {
        PBEKeySpec spec = new PBEKeySpec(password, salt, ITERATIONS, 256);
        try { return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(); }
        finally { spec.clearPassword(); }
    }

    static byte[] encrypt(WalletCrypto.Secrets secrets, char[] password) {
        checkPassword(password);
        byte[] mnemonic = secrets.mnemonic == null ? new byte[0] : secrets.mnemonic.getBytes(StandardCharsets.US_ASCII);
        byte[] plain = ByteBuffer.allocate(35 + mnemonic.length).put((byte) 1).put(secrets.key).putShort((short) mnemonic.length).put(mnemonic).array();
        byte[] salt = new byte[16], nonce = new byte[12], derived = null;
        WalletCrypto.RANDOM.nextBytes(salt);
        WalletCrypto.RANDOM.nextBytes(nonce);
        byte[] header = ByteBuffer.allocate(HEADER_BYTES).put(MAGIC).put((byte) 1).putInt(ITERATIONS).put(salt).put(nonce).putInt(plain.length + 16).array();
        try {
            derived = key(password, salt);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(derived, "AES"), new GCMParameterSpec(128, nonce));
            cipher.updateAAD(header);
            byte[] encrypted = cipher.doFinal(plain);
            return ByteBuffer.allocate(header.length + encrypted.length).put(header).put(encrypted).array();
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("系统无法加密钱包保险库");
        } finally {
            Arrays.fill(plain, (byte) 0);
            Arrays.fill(mnemonic, (byte) 0);
            if (derived != null) Arrays.fill(derived, (byte) 0);
        }
    }

    static WalletCrypto.Secrets decrypt(byte[] vault, char[] password) {
        checkPassword(password);
        if (vault == null || vault.length < HEADER_BYTES + 51 || vault.length > MAX_BYTES) throw new IllegalArgumentException("保险库大小无效");
        // Copy the envelope so another thread cannot mutate it after validation.
        byte[] snapshot = vault.clone(), derived = null, plain = null;
        try {
            ByteBuffer input = ByteBuffer.wrap(snapshot);
            for (byte value : MAGIC) if (input.get() != value) throw new IllegalArgumentException("保险库标识无效");
            if (input.get() != 1 || input.getInt() != ITERATIONS) throw new IllegalArgumentException("不支持的保险库版本或 KDF 参数");
            byte[] salt = new byte[16], nonce = new byte[12];
            input.get(salt).get(nonce);
            int length = input.getInt();
            if (length != input.remaining()) throw new IllegalArgumentException("保险库长度不匹配");
            derived = key(password, salt);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(derived, "AES"), new GCMParameterSpec(128, nonce));
            cipher.updateAAD(snapshot, 0, HEADER_BYTES);
            plain = cipher.doFinal(snapshot, HEADER_BYTES, length);
            ByteBuffer payload = ByteBuffer.wrap(plain);
            if (payload.get() != 1) throw new IllegalArgumentException("不支持的账户格式");
            byte[] privateKey = new byte[32];
            payload.get(privateKey);
            int wordLength = Short.toUnsignedInt(payload.getShort());
            if (wordLength > 256 || wordLength != payload.remaining()) { Arrays.fill(privateKey, (byte) 0); throw new IllegalArgumentException("账户内容长度无效"); }
            byte[] words = new byte[wordLength];
            payload.get(words);
            WalletCrypto.Secrets result = null;
            try {
                result = new WalletCrypto.Secrets(privateKey, wordLength == 0 ? null : new String(words, StandardCharsets.US_ASCII));
                WalletCrypto.verifyMnemonicKey(result);
                return result;
            } catch (RuntimeException ex) {
                if (result != null) result.close();
                throw new IllegalArgumentException("账户内容校验失败");
            } finally { Arrays.fill(privateKey, (byte) 0); Arrays.fill(words, (byte) 0); }
        } catch (GeneralSecurityException ex) {
            throw new IllegalArgumentException("密码错误或保险库已损坏");
        } finally {
            Arrays.fill(snapshot, (byte) 0);
            if (derived != null) Arrays.fill(derived, (byte) 0);
            if (plain != null) Arrays.fill(plain, (byte) 0);
        }
    }
}
