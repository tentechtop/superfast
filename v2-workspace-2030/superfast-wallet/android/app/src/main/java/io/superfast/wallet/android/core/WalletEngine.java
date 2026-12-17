package io.superfast.wallet.android.core;

import java.math.BigInteger;
import java.util.Arrays;
import java.util.UUID;
import java.util.function.LongSupplier;
import org.web3j.crypto.Credentials;
import org.web3j.crypto.ECKeyPair;
import org.web3j.crypto.Hash;
import org.web3j.crypto.RawTransaction;
import org.web3j.crypto.TransactionEncoder;
import org.web3j.utils.Numeric;

/** Pure Java trusted wallet engine. No filesystem, RPC, UI, arbitrary data, or generic signing API. */
public final class WalletEngine {
    public static final String DERIVATION_PATH = WalletCrypto.DERIVATION_PATH;
    public static final long APPROVAL_LIFETIME_MS = 60_000;
    private byte[] unlockedKey;
    private String currentAddress;
    private String selectedNetwork;
    private long epoch;
    private Approval pending;
    private final LongSupplier milliseconds;
    private final LongSupplier nanoseconds;

    public WalletEngine() { this(System::currentTimeMillis, System::nanoTime); }
    WalletEngine(LongSupplier milliseconds, LongSupplier nanoseconds) { this.milliseconds = milliseconds; this.nanoseconds = nanoseconds; }

    public static final class CreatedWallet {
        public final byte[] vault;
        public final String mnemonic;
        public final String address;
        private CreatedWallet(byte[] vault, String mnemonic, String address) { this.vault = vault; this.mnemonic = mnemonic; this.address = address; }
    }

    private static CreatedWallet seal(WalletCrypto.Secrets secrets, char[] password) {
        try (WalletCrypto.Secrets closeable = secrets) { return new CreatedWallet(WalletVault.encrypt(secrets, password), secrets.mnemonic, secrets.address); }
    }
    public static CreatedWallet create(char[] password) { WalletVault.checkPassword(password); return seal(WalletCrypto.create(), password); }
    public static CreatedWallet importMnemonic(String words, char[] password) { WalletVault.checkPassword(password); return seal(WalletCrypto.fromMnemonic(words), password); }
    public static CreatedWallet importPrivateKey(String key, char[] password) { WalletVault.checkPassword(password); return seal(WalletCrypto.fromPrivateKey(key), password); }

    public String unlock(byte[] vault, char[] password) {
        final long attempt;
        synchronized (this) { lock(); attempt = epoch; }
        try (WalletCrypto.Secrets secrets = WalletVault.decrypt(vault, password)) {
            synchronized (this) {
                if (epoch != attempt) throw new IllegalStateException("解锁期间会话已改变，请重新解锁");
                unlockedKey = secrets.key.clone();
                currentAddress = secrets.address;
                epoch++;
                return currentAddress;
            }
        }
    }
    public synchronized void lock() {
        if (unlockedKey != null) Arrays.fill(unlockedKey, (byte) 0);
        unlockedKey = null;
        currentAddress = null;
        selectedNetwork = null;
        pending = null;
        epoch++;
    }
    public synchronized boolean isUnlocked() { return unlockedKey != null; }
    public synchronized String address() { requireUnlocked(); return currentAddress; }
    public synchronized long sessionVersion() { return epoch; }
    public synchronized boolean isSessionActive(long version) { return unlockedKey != null && epoch == version; }
    private void requireUnlocked() { if (unlockedKey == null) throw new IllegalStateException("钱包已锁定"); }

    public byte[] changePassword(byte[] vault, char[] oldPassword, char[] newPassword) {
        lock();
        try (WalletCrypto.Secrets secrets = WalletVault.decrypt(vault, oldPassword)) { return WalletVault.encrypt(secrets, newPassword); }
        finally { lock(); }
    }
    public static String backupMnemonic(byte[] vault, char[] password) {
        try (WalletCrypto.Secrets secrets = WalletVault.decrypt(vault, password)) {
            if (secrets.mnemonic == null) throw new IllegalStateException("此账户由私钥导入，没有助记词");
            return secrets.mnemonic;
        }
    }
    public static String exportPrivateKey(byte[] vault, char[] password) {
        try (WalletCrypto.Secrets secrets = WalletVault.decrypt(vault, password)) { return Numeric.toHexString(secrets.key); }
    }

    private static String binding(NetworkConfig config) {
        if (config == null) throw new IllegalArgumentException("请先配置网络");
        return config.cosmosChainId + "\n" + config.evmRpc + "\n" + config.rest + "\n" + config.cometRpc;
    }
    public synchronized void selectNetwork(NetworkConfig config) {
        String next = binding(config);
        if (!next.equals(selectedNetwork)) { selectedNetwork = next; pending = null; epoch++; }
    }
    public synchronized void invalidateApprovals() { pending = null; epoch++; }

    public static final class Approval {
        public final String id, from, to, cosmosChainId;
        public final BigInteger chainId, value, nonce, gasPrice, gasLimit, maxFee;
        public final long expiresAtMillis;
        private final String network;
        private final long session, expiresNanos;
        private Approval(String from, String to, NetworkConfig config, BigInteger value, BigInteger nonce, BigInteger gasPrice, BigInteger gasLimit, long session, long nowMillis, long nowNanos) {
            this.id = UUID.randomUUID().toString(); this.from = from; this.to = to;
            this.cosmosChainId = config.cosmosChainId; this.chainId = config.evmChainId;
            this.value = value; this.nonce = nonce; this.gasPrice = gasPrice; this.gasLimit = gasLimit;
            this.maxFee = gasPrice.multiply(gasLimit); this.expiresAtMillis = nowMillis + APPROVAL_LIFETIME_MS;
            this.network = binding(config); this.session = session; this.expiresNanos = nowNanos + APPROVAL_LIFETIME_MS * 1_000_000L;
        }
    }
    public synchronized Approval prepareNativeTransfer(NetworkConfig config, String to, String amountSfast, BigInteger nonce, BigInteger gasPrice, BigInteger gasLimit) {
        requireUnlocked();
        pending = null;
        selectNetwork(config);
        BigInteger value = Amounts.parseSfast(amountSfast);
        String recipient = WalletCrypto.recipient(to);
        if (nonce == null || nonce.signum() < 0 || nonce.compareTo(BigInteger.ONE.shiftLeft(64).subtract(BigInteger.ONE)) >= 0) throw new IllegalArgumentException("nonce 超出范围");
        if (gasPrice == null || gasPrice.signum() <= 0 || gasPrice.bitLength() > 256) throw new IllegalArgumentException("Gas 价格无效");
        if (gasLimit == null || gasLimit.compareTo(BigInteger.valueOf(21000)) < 0 || gasLimit.compareTo(BigInteger.valueOf(30_000_000)) > 0) throw new IllegalArgumentException("Gas 上限无效");
        if (gasPrice.multiply(gasLimit).add(value).bitLength() > 256) throw new IllegalArgumentException("总金额超过 uint256");
        pending = new Approval(currentAddress, recipient, config, value, nonce, gasPrice, gasLimit, epoch, milliseconds.getAsLong(), nanoseconds.getAsLong());
        return pending;
    }
    public synchronized String signTransfer(String approvalId, NetworkConfig expectedConfig) {
        requireUnlocked();
        Approval approval = pending;
        pending = null; // Every consumption attempt invalidates the snapshot, including failures.
        if (approval == null || !approval.id.equals(approvalId) || approval.session != epoch || !approval.from.equals(currentAddress)
            || !approval.network.equals(binding(expectedConfig)) || !approval.network.equals(selectedNetwork)
            || nanoseconds.getAsLong() - approval.expiresNanos >= 0) throw new IllegalStateException("转账授权已失效，请重新核对并确认");
        RawTransaction transaction = RawTransaction.createEtherTransaction(approval.nonce, approval.gasPrice, approval.gasLimit, approval.to, approval.value);
        Credentials credentials = Credentials.create(ECKeyPair.create(new BigInteger(1, unlockedKey)));
        return Numeric.toHexString(TransactionEncoder.signMessage(transaction, approval.chainId.longValueExact(), credentials));
    }
    public static String transactionHash(String raw) {
        if (raw == null || raw.length() > 4096 || !raw.matches("0x(?:[0-9a-fA-F]{2})+")) throw new IllegalArgumentException("签名交易编码无效");
        return Hash.sha3(raw);
    }
}
