package io.superfast.wallet.android;

import android.content.Context;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Device-bound outer envelope. The inner bytes MUST already be password-encrypted. */
public final class AndroidVault {
    public static final String KEY_ALIAS = "superfast.wallet.vault.v1";
    public static final String FILE_NAME = "wallet.v1.bin";
    private static final Object FILE_LOCK = new Object();
    private static final int MAGIC = 0x53465731;
    private static final int MAX_BYTES = 1024 * 1024;
    private final AtomicFile file;
    private final byte[] aad;

    public AndroidVault(Context context) {
        File directory = context.getApplicationContext().getNoBackupFilesDir();
        file = new AtomicFile(new File(directory, FILE_NAME));
        aad = (context.getPackageName() + "/superfast-vault/v1").getBytes(StandardCharsets.UTF_8);
    }

    public boolean exists() {
        synchronized (FILE_LOCK) {
            File base = file.getBaseFile();
            return base.exists() || new File(base.getPath() + ".bak").exists() || new File(base.getPath() + ".new").exists();
        }
    }

    public byte[] read() throws IOException, GeneralSecurityException {
        synchronized (FILE_LOCK) { return readLocked(); }
    }

    public void create(byte[] innerVault) throws IOException, GeneralSecurityException {
        synchronized (FILE_LOCK) {
            if (exists()) throw new IOException("本机已有钱包，不允许覆盖；请解锁现有钱包");
            validateSize(innerVault);
            writeLocked(wrap(innerVault, true));
        }
    }

    public void replace(byte[] expectedInnerVault, byte[] replacement) throws IOException, GeneralSecurityException {
        synchronized (FILE_LOCK) {
            validateSize(replacement);
            byte[] current = readLocked();
            try {
                if (!MessageDigest.isEqual(current, expectedInnerVault)) throw new IOException("钱包已变化，请重新解锁后操作");
                writeLocked(wrap(replacement, false));
            } finally { Arrays.fill(current, (byte) 0); }
        }
    }

    private byte[] readLocked() throws IOException, GeneralSecurityException {
        byte[] encoded;
        try (FileInputStream input = file.openRead(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int read;
            while ((read = input.read(buffer)) != -1) {
                if (output.size() + read > MAX_BYTES) throw new IOException("钱包文件超过大小限制");
                output.write(buffer, 0, read);
            }
            encoded = output.toByteArray();
        }
        try (DataInputStream input = new DataInputStream(new ByteArrayInputStream(encoded))) {
            if (input.readInt() != MAGIC || input.readUnsignedByte() != 12) throw new IOException("钱包文件格式无效");
            byte[] iv = new byte[12]; input.readFully(iv);
            int size = input.readInt();
            if (size < 16 || size > MAX_BYTES - 64 || input.available() != size) throw new IOException("钱包文件长度无效");
            byte[] ciphertext = new byte[size]; input.readFully(ciphertext);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, iv));
            cipher.updateAAD(aad);
            return cipher.doFinal(ciphertext);
        } finally { Arrays.fill(encoded, (byte) 0); }
    }

    private byte[] wrap(byte[] innerVault, boolean createKey) throws IOException, GeneralSecurityException {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key(createKey));
        cipher.updateAAD(aad);
        byte[] ciphertext = cipher.doFinal(innerVault);
        byte[] iv = cipher.getIV();
        if (iv.length != 12) throw new GeneralSecurityException("设备返回了不支持的 GCM IV");
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (DataOutputStream data = new DataOutputStream(output)) {
            data.writeInt(MAGIC); data.writeByte(iv.length); data.write(iv);
            data.writeInt(ciphertext.length); data.write(ciphertext);
        }
        return output.toByteArray();
    }

    private SecretKey key(boolean create) throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!store.containsAlias(KEY_ALIAS)) {
            if (!create) throw new GeneralSecurityException("设备密钥不可用；不能在本设备解密此钱包");
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true);
            if (Build.VERSION.SDK_INT >= 28) spec.setUnlockedDeviceRequired(true);
            generator.init(spec.build()); generator.generateKey();
        }
        return (SecretKey) store.getKey(KEY_ALIAS, null);
    }

    private void writeLocked(byte[] encoded) throws IOException {
        FileOutputStream output = null;
        try {
            output = file.startWrite();
            output.write(encoded);
            output.flush(); output.getFD().sync();
            file.finishWrite(output);
        } catch (IOException | RuntimeException error) {
            if (output != null) file.failWrite(output);
            throw error;
        } finally { Arrays.fill(encoded, (byte) 0); }
    }

    private static void validateSize(byte[] bytes) throws IOException {
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_BYTES - 128) throw new IOException("加密钱包数据大小无效");
    }
}
