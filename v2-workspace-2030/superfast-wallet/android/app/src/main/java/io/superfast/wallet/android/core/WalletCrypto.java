package io.superfast.wallet.android.core;

import java.math.BigInteger;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.Locale;
import org.web3j.crypto.Bip32ECKeyPair;
import org.web3j.crypto.Credentials;
import org.web3j.crypto.ECKeyPair;
import org.web3j.crypto.Keys;
import org.web3j.crypto.MnemonicUtils;
import org.web3j.crypto.Sign;
import org.web3j.utils.Numeric;

/** BIP39, HD, secp256k1, and Ethereum address operations are delegated to web3j. */
final class WalletCrypto {
    static final SecureRandom RANDOM = new SecureRandom();
    static final String DERIVATION_PATH = "m/44'/60'/0'/0/0";
    private WalletCrypto() {}

    static final class Secrets implements AutoCloseable {
        final byte[] key;
        final String address;
        String mnemonic;
        Secrets(byte[] key, String mnemonic) {
            validateKey(key);
            this.key = key.clone();
            this.mnemonic = mnemonic;
            this.address = Credentials.create(ECKeyPair.create(new BigInteger(1, key))).getAddress().toLowerCase(Locale.ROOT);
        }
        public void close() { Arrays.fill(key, (byte) 0); mnemonic = null; }
    }

    static Secrets create() {
        byte[] entropy = new byte[32];
        RANDOM.nextBytes(entropy);
        try { return fromMnemonic(MnemonicUtils.generateMnemonic(entropy)); }
        finally { Arrays.fill(entropy, (byte) 0); }
    }

    static String normalizeMnemonic(String input) {
        if (input == null || input.length() > 512) throw new IllegalArgumentException("助记词格式无效");
        String words = Normalizer.normalize(input, Normalizer.Form.NFKD).trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
        if (words.length() > 256 || !words.matches("[a-z]+(?: [a-z]+){11,23}")) throw new IllegalArgumentException("请输入 12、15、18、21 或 24 个英文助记词");
        int count = words.split(" ").length;
        if (count % 3 != 0 || !MnemonicUtils.validateMnemonic(words)) throw new IllegalArgumentException("助记词词表或校验和无效");
        return words;
    }

    static Secrets fromMnemonic(String input) {
        String words = normalizeMnemonic(input);
        byte[] seed = MnemonicUtils.generateSeed(words, "");
        byte[] key = null;
        try {
            int hard = Bip32ECKeyPair.HARDENED_BIT;
            Bip32ECKeyPair root = Bip32ECKeyPair.generateKeyPair(seed);
            Bip32ECKeyPair derived = Bip32ECKeyPair.deriveKeyPair(root, new int[]{44 | hard, 60 | hard, hard, 0, 0});
            key = Numeric.toBytesPadded(derived.getPrivateKey(), 32);
            return new Secrets(key, words);
        } finally {
            Arrays.fill(seed, (byte) 0);
            if (key != null) Arrays.fill(key, (byte) 0);
        }
    }

    static Secrets fromPrivateKey(String input) {
        if (input == null || !input.matches("(?:0x)?[0-9a-fA-F]{64}")) throw new IllegalArgumentException("私钥须为 32 字节十六进制，可带 0x 前缀");
        byte[] key = Numeric.hexStringToByteArray(input);
        try { return new Secrets(key, null); }
        finally { Arrays.fill(key, (byte) 0); }
    }

    static void validateKey(byte[] key) {
        if (key == null || key.length != 32) throw new IllegalArgumentException("私钥长度无效");
        BigInteger value = new BigInteger(1, key);
        if (value.signum() <= 0 || value.compareTo(Sign.CURVE_PARAMS.getN()) >= 0) throw new IllegalArgumentException("私钥超出 secp256k1 范围");
    }

    static void verifyMnemonicKey(Secrets secrets) {
        if (secrets.mnemonic == null) return;
        try (Secrets derived = fromMnemonic(secrets.mnemonic)) {
            if (!MessageDigest.isEqual(derived.key, secrets.key)) throw new IllegalArgumentException("保险库助记词与账户不一致");
        }
    }

    static String recipient(String value) {
        String address = Addresses.parse(value).ethereum;
        if (value.startsWith("0x")) {
            String body = value.substring(2);
            boolean mixed = !body.equals(body.toLowerCase(Locale.ROOT)) && !body.equals(body.toUpperCase(Locale.ROOT));
            if (mixed && !value.equals(Keys.toChecksumAddress(address))) throw new IllegalArgumentException("收款地址 EIP-55 校验和错误");
        }
        if (address.equals("0x0000000000000000000000000000000000000000")) throw new IllegalArgumentException("不允许向零地址转账");
        return address;
    }
}
