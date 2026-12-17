package io.superfast.wallet.android.core;

import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import org.web3j.crypto.MnemonicUtils;
import org.web3j.crypto.SignedRawTransaction;
import org.web3j.crypto.TransactionDecoder;
import org.web3j.utils.Numeric;

/** Published test vectors are only for offline assertions; never fund these accounts. */
public final class WalletTests {
    private static int checks;
    private static final String BIP39 = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
    private static final String EIP155_KEY = "46".repeat(32);
    private static final String TO = "0x3535353535353535353535353535353535353535";
    private static final String EIP155_RAW = "0xf86c098504a817c800825208943535353535353535353535353535353535353535880de0b6b3a76400008025a028ef61340bd939bc2195fe537567866003e1a15d3c71ff63e1590620aa636276a067cbe9d8997f761aecb703304b3800ccf555c9f3dc64214b297fb1966a3b6d83";
    private static final char[] PASSWORD = "offline-test-password-123".toCharArray();
    private interface Checked { void run() throws Exception; }
    private static void check(boolean condition, String label) { checks++; if (!condition) throw new AssertionError(label); }
    private static void rejects(Checked action, String label) throws Exception {
        checks++;
        try { action.run(); } catch (IllegalArgumentException | IllegalStateException expected) { return; }
        throw new AssertionError(label);
    }
    private static NetworkConfig network(String id, String rpc) { return new NetworkConfig("superfast-local-" + id, rpc, "http://127.0.0.1:1317", "http://127.0.0.1:26657"); }
    private static WalletEngine.Approval prepare(WalletEngine engine, NetworkConfig network) {
        return engine.prepareNativeTransfer(network, TO, "1.000000000000000001", BigInteger.ZERO, BigInteger.valueOf(2_000_000_000L), BigInteger.valueOf(21000));
    }

    public static void main(String[] args) throws Exception {
        check(MnemonicUtils.getWords().size() == 2048, "Bundled BIP39 wordlist missing");
        check(Numeric.toHexStringNoPrefix(MnemonicUtils.generateSeed(BIP39, "TREZOR")).equals("c55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04"), "Published BIP39 seed vector differs");
        WalletEngine.CreatedWallet hd = WalletEngine.importMnemonic(BIP39, PASSWORD);
        check(hd.address.equals("0x9858effd232b4033e47d90003d41ec34ecaeda94"), "Ethereum BIP44 address differs from independent ethers vector");
        check(WalletEngine.backupMnemonic(hd.vault, PASSWORD).equals(BIP39), "Explicit mnemonic backup changed words");
        try (WalletCrypto.Secrets normalized = WalletCrypto.fromMnemonic(BIP39.toUpperCase().replace(" ", "\n  "))) { check(normalized.address.equals(hd.address), "Mnemonic whitespace normalization differs"); }
        for (String invalid : new String[]{"", "abandon ".repeat(12), "unknownword ".repeat(12), BIP39 + " about", "x".repeat(513)}) rejects(() -> WalletCrypto.fromMnemonic(invalid), "Invalid mnemonic accepted");
        for (String invalid : new String[]{"", "0".repeat(64), "f".repeat(64), "1", "0x" + "g".repeat(64), " " + EIP155_KEY}) rejects(() -> WalletCrypto.fromPrivateKey(invalid), "Invalid private key accepted");
        rejects(() -> WalletEngine.create("short".toCharArray()), "Weak password accepted");

        WalletEngine.CreatedWallet random = WalletEngine.create(PASSWORD);
        WalletEngine.CreatedWallet random2 = WalletEngine.create(PASSWORD);
        check(random.mnemonic.split(" ").length == 24 && MnemonicUtils.validateMnemonic(random.mnemonic), "Generated mnemonic is not valid 256-bit BIP39");
        check(!random.address.equals(random2.address) && !random.mnemonic.equals(random2.mnemonic), "Generated wallets repeated");
        check(random.vault.length < 4096 && !Arrays.equals(random.vault, random2.vault), "Vault bounds or randomization failed");
        WalletEngine.CreatedWallet sameHd = WalletEngine.importMnemonic(BIP39, PASSWORD);
        check(!Arrays.equals(hd.vault, sameHd.vault), "Encryption reused salt and nonce");
        check(ByteBuffer.wrap(hd.vault).getInt(5) == 600000, "Unexpected PBKDF2 work factor");
        rejects(() -> WalletVault.decrypt(hd.vault, "different-password".toCharArray()), "Wrong password accepted");
        for (int index : new int[]{0, 4, 5, 10, 26, hd.vault.length - 1}) {
            byte[] changed = hd.vault.clone(); changed[index] ^= 1;
            rejects(() -> WalletVault.decrypt(changed, PASSWORD), "Tampered vault accepted");
        }
        rejects(() -> WalletVault.decrypt(Arrays.copyOf(hd.vault, hd.vault.length - 1), PASSWORD), "Truncated vault accepted");
        rejects(() -> WalletVault.decrypt(Arrays.copyOf(hd.vault, hd.vault.length + 1), PASSWORD), "Trailing vault content accepted");
        rejects(() -> WalletVault.decrypt(new byte[4097], PASSWORD), "Oversized vault accepted");

        WalletEngine.CreatedWallet privateWallet = WalletEngine.importPrivateKey(EIP155_KEY, PASSWORD);
        check(privateWallet.mnemonic == null, "Private-key import invented a mnemonic");
        check(WalletEngine.exportPrivateKey(privateWallet.vault, PASSWORD).equals("0x" + EIP155_KEY), "Explicit private-key export differs");
        rejects(() -> WalletEngine.backupMnemonic(privateWallet.vault, PASSWORD), "Private-key account invented backup words");
        WalletEngine engine = new WalletEngine();
        check(!engine.isUnlocked(), "New engine unexpectedly unlocked");
        rejects(engine::address, "Locked engine exposed a current address");
        check(engine.unlock(privateWallet.vault, PASSWORD).equals(privateWallet.address), "Unlock address differs");
        NetworkConfig eipNetwork = network("1", "http://127.0.0.1:8545");
        WalletEngine.Approval vector = engine.prepareNativeTransfer(eipNetwork, TO, "1", BigInteger.valueOf(9), BigInteger.valueOf(20_000_000_000L), BigInteger.valueOf(21000));
        String vectorRaw = engine.signTransfer(vector.id, eipNetwork);
        check(vectorRaw.equals(EIP155_RAW), "Official EIP-155 signed transaction vector differs");
        SignedRawTransaction vectorDecoded = (SignedRawTransaction) TransactionDecoder.decode(vectorRaw);
        check(vectorDecoded.getFrom().equals(privateWallet.address), "EIP-155 sender recovery differs");
        check(vectorDecoded.getChainId() == 1L && vectorDecoded.getData().isEmpty(), "Chain domain or empty transaction data differs");
        check(WalletEngine.transactionHash(vectorRaw).matches("0x[0-9a-f]{64}"), "Transaction hash malformed");
        rejects(() -> engine.signTransfer(vector.id, eipNetwork), "Single-use approval was reused");

        NetworkConfig maxNetwork = network("999999999999999", "http://127.0.0.1:8545");
        WalletEngine.Approval precise = prepare(engine, maxNetwork);
        check(precise.value.equals(new BigInteger("1000000000000000001")) && precise.maxFee.equals(new BigInteger("42000000000000")), "Approval amount or fee lost integer precision");
        SignedRawTransaction decoded = (SignedRawTransaction) TransactionDecoder.decode(engine.signTransfer(precise.id, maxNetwork));
        check(decoded.getValue().equals(precise.value) && decoded.getChainId() == 999999999999999L, "Large chain ID or amount changed during encoding");
        check(decoded.getFrom().equals(privateWallet.address), "Large chain ID sender recovery differs");
        WalletEngine.Approval replaced = prepare(engine, maxNetwork);
        prepare(engine, maxNetwork);
        rejects(() -> engine.signTransfer(replaced.id, maxNetwork), "Old replaced approval accepted");
        WalletEngine.Approval wrongNetwork = prepare(engine, maxNetwork);
        rejects(() -> engine.signTransfer(wrongNetwork.id, network("999999999999999", "http://127.0.0.1:8546")), "Changed endpoint accepted");
        WalletEngine.Approval changed = prepare(engine, maxNetwork);
        engine.selectNetwork(eipNetwork);
        engine.selectNetwork(maxNetwork);
        rejects(() -> engine.signTransfer(changed.id, maxNetwork), "Approval survived away-and-back network change");
        WalletEngine.Approval cancelled = prepare(engine, maxNetwork);
        engine.invalidateApprovals();
        rejects(() -> engine.signTransfer(cancelled.id, maxNetwork), "Explicitly invalidated approval accepted");
        WalletEngine.Approval locked = prepare(engine, maxNetwork);
        long session = engine.sessionVersion();
        engine.lock();
        check(!engine.isSessionActive(session), "Locked session remained current");
        engine.unlock(privateWallet.vault, PASSWORD);
        rejects(() -> engine.signTransfer(locked.id, maxNetwork), "Approval survived lock/unlock");
        WalletEngine.Approval switched = prepare(engine, maxNetwork);
        engine.unlock(hd.vault, PASSWORD);
        rejects(() -> engine.signTransfer(switched.id, maxNetwork), "Approval survived account switch");

        AtomicLong millis = new AtomicLong(1700000000000L), nanos = new AtomicLong(1000000L);
        WalletEngine clocked = new WalletEngine(millis::get, nanos::get);
        clocked.unlock(privateWallet.vault, PASSWORD);
        WalletEngine.Approval expired = prepare(clocked, maxNetwork);
        millis.addAndGet(-100000); // Wall clock rollback cannot extend an approval.
        nanos.addAndGet(60_000_000_001L);
        rejects(() -> clocked.signTransfer(expired.id, maxNetwork), "Expired approval accepted after wall-clock rollback");
        clocked.lock();
        for (String amount : new String[]{"0", "-1", "+1", "1e18", "01", "1.", "0.0000000000000000001", "1".repeat(101)}) rejects(() -> Amounts.parseSfast(amount), "Invalid amount accepted");
        check(Amounts.parseSfast("0.000000000000000001").equals(BigInteger.ONE), "Minimum amount differs");
        check(Amounts.parseSfast("10000000000").equals(new BigInteger("10000000000000000000000000000")), "Large amount lost precision");
        rejects(() -> engine.prepareNativeTransfer(maxNetwork, TO, "1", BigInteger.ONE.shiftLeft(64), BigInteger.ONE, BigInteger.valueOf(21000)), "Oversized nonce accepted");
        rejects(() -> engine.prepareNativeTransfer(maxNetwork, TO, "1", BigInteger.ONE.shiftLeft(64).subtract(BigInteger.ONE), BigInteger.ONE, BigInteger.valueOf(21000)), "EIP-2681 exhausted nonce accepted");
        rejects(() -> engine.prepareNativeTransfer(maxNetwork, TO, "1", BigInteger.ZERO, BigInteger.ZERO, BigInteger.valueOf(21000)), "Zero gas price accepted");
        rejects(() -> engine.prepareNativeTransfer(maxNetwork, TO, "1", BigInteger.ZERO, BigInteger.ONE, BigInteger.valueOf(20999)), "Insufficient gas limit accepted");
        rejects(() -> engine.prepareNativeTransfer(maxNetwork, "0x0000000000000000000000000000000000000000", "1", BigInteger.ZERO, BigInteger.ONE, BigInteger.valueOf(21000)), "Zero recipient accepted");

        char[] newPassword = "new-offline-password-456".toCharArray();
        byte[] rewrapped = engine.changePassword(hd.vault, PASSWORD, newPassword);
        check(!engine.isUnlocked(), "Password rotation did not lock session");
        rejects(() -> engine.unlock(rewrapped, PASSWORD), "Old password accepted rotated vault");
        check(engine.unlock(rewrapped, newPassword).equals(hd.address), "Password rotation changed account");
        engine.lock();

        AtomicReference<Throwable> concurrentResult = new AtomicReference<>();
        Thread unlocking = new Thread(() -> { try { engine.unlock(hd.vault, PASSWORD); } catch (Throwable ex) { concurrentResult.set(ex); } });
        unlocking.start();
        boolean inKdf = false;
        long deadline = System.nanoTime() + 5_000_000_000L;
        while (System.nanoTime() < deadline && unlocking.isAlive()) {
            for (StackTraceElement frame : unlocking.getStackTrace()) if (frame.getClassName().equals(WalletVault.class.getName()) && frame.getMethodName().equals("key")) inKdf = true;
            if (inKdf) break;
            Thread.sleep(1);
        }
        check(inKdf, "Could not observe concurrent unlock KDF");
        engine.lock();
        unlocking.join(10000);
        check(!unlocking.isAlive() && !engine.isUnlocked() && concurrentResult.get() instanceof IllegalStateException, "Lock during KDF failed to cancel stale unlock");
        Arrays.fill(PASSWORD, '\0'); Arrays.fill(newPassword, '\0');
        System.out.println("PASS: " + checks + " wallet assertions (BIP39/HD/EIP155, encrypted vault, exact values, session and approval invalidation)");
    }
}
