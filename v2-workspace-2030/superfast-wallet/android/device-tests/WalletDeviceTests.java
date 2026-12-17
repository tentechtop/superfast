package io.superfast.wallet.android;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.KeyguardManager;
import android.content.Context;
import android.os.Bundle;
import io.superfast.wallet.android.core.WalletEngine;
import io.superfast.wallet.android.core.NetworkConfig;
import io.superfast.wallet.android.core.Amounts;
import io.superfast.wallet.android.core.Addresses;
import java.io.File;
import java.nio.file.Files;
import java.math.BigInteger;
import java.security.KeyStore;
import java.util.Arrays;
import org.json.JSONObject;
import org.json.JSONArray;
import android.content.Intent;
import android.app.AlertDialog;
import android.widget.EditText;
import android.view.View;
import android.view.WindowManager;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ExecutorService;

/** Test-only APK, separate UID. This class is never packaged in the user app. */
public final class WalletDeviceTests extends Instrumentation {
    private static final String PACKAGE = "io.superfast.wallet.android.acceptance";
    // Public fixture passwords, never used in the user's application or on real funds.
    private static final char[] BEFORE = "isolated-test-only-before-2026!".toCharArray();
    private static final char[] AFTER = "isolated-test-only-after-2026!".toCharArray();
    private Bundle arguments;
    private String phase = "start";
    private int assertions;
    private final JSONArray checks = new JSONArray();
    @Override public void onCreate(Bundle args) { arguments = args == null ? new Bundle() : args; start(); }
    private void check(boolean value, String name) throws Exception {
        if (!value) throw new Exception(name);
        assertions++; checks.put(name);
    }
    private interface Attempt { void run() throws Exception; }
    private void rejected(Attempt attempt, String name) throws Exception {
        boolean denied = false; try { attempt.run(); } catch (Exception expected) { denied = true; }
        check(denied, name);
    }
    @Override public void onStart() {
        JSONObject result = new JSONObject();
        WalletEngine engine = new WalletEngine();
        try {
            Context context = getTargetContext();
            check(PACKAGE.equals(context.getPackageName()), "isolated_application_uid");
            KeyguardManager keyguard = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
            if (keyguard.isDeviceLocked()) {
                result.put("result", "DEVICE_LOCKED");
                result.put("message", "Unlock the provided phone to exercise its device-bound Keystore");
            } else {
                AndroidVault vault = new AndroidVault(context);
                phase = arguments.getString("phase", "prepare");
                if ("prepare".equals(phase)) prepare(context, vault, engine, result);
                else if ("transfer".equals(phase)) transfer(vault, engine, result);
                else if ("restart".equals(phase)) restart(vault, engine, result);
                else if ("lifecycle".equals(phase)) lifecycle(context, vault, result);
                else throw new Exception("Unknown phase");
                result.put("result", "PASS");
            }
        } catch (Throwable failure) {
            // Do not print exception messages/stack traces: library errors may contain secrets.
            try {
                result.put("result", "FAIL"); result.put("failedPhase", phase); result.put("errorType", failure.getClass().getSimpleName());
                // This phase only performs fixed public RPC; never include crypto exception text.
                if (phase.startsWith("restart-public-rpc") && failure.getMessage() != null && failure.getMessage().length() < 200) result.put("rpcDiagnostic", failure.getMessage());
            } catch (Exception ignored) {}
        } finally {
            engine.lock();
            try { result.put("phase", phase); result.put("assertions", assertions); result.put("checks", checks); result.put("deviceSdk", android.os.Build.VERSION.SDK_INT); } catch (Exception ignored) {}
            Bundle output = new Bundle(); output.putString("report", result.toString());
            finish("PASS".equals(result.optString("result")) ? Activity.RESULT_OK : Activity.RESULT_CANCELED, output);
        }
    }
    private void prepare(Context context, AndroidVault vault, WalletEngine engine, JSONObject result) throws Exception {
        check(!vault.exists(), "fresh_test_vault_only");
        WalletEngine.CreatedWallet created = WalletEngine.create(BEFORE);
        String expected = created.address;
        WalletEngine.CreatedWallet imported = WalletEngine.importMnemonic(created.mnemonic, BEFORE);
        check(imported.address.equalsIgnoreCase(expected), "mnemonic_import_same_account");
        String privateKey = WalletEngine.exportPrivateKey(created.vault, BEFORE);
        WalletEngine.CreatedWallet keyImport = WalletEngine.importPrivateKey(privateKey, BEFORE);
        check(keyImport.address.equalsIgnoreCase(expected), "private_key_import_same_account");
        check(WalletEngine.backupMnemonic(created.vault, BEFORE).equals(created.mnemonic), "explicit_backup_roundtrip");
        rejected(() -> WalletEngine.importMnemonic("invalid mnemonic", BEFORE), "invalid_mnemonic_rejected");
        rejected(() -> WalletEngine.importPrivateKey("0x00", BEFORE), "invalid_key_rejected");
        vault.create(created.vault);
        rejected(() -> vault.create(created.vault), "existing_vault_not_overwritten");
        byte[] restored = vault.read();
        check(Arrays.equals(created.vault, restored), "android_keystore_wrap_unwrap");
        byte[] file = Files.readAllBytes(new File(context.getNoBackupFilesDir(), AndroidVault.FILE_NAME).toPath());
        check(!Arrays.equals(file, restored), "device_envelope_is_distinct");
        check(!new String(file, java.nio.charset.StandardCharsets.ISO_8859_1).contains(created.mnemonic), "no_plaintext_mnemonic_on_disk");
        KeyStore store = KeyStore.getInstance("AndroidKeyStore"); store.load(null);
        check(store.containsAlias(AndroidVault.KEY_ALIAS), "keystore_alias_created");
        check(store.getKey(AndroidVault.KEY_ALIAS, null).getEncoded() == null, "keystore_key_not_exportable");
        byte[] tampered = created.vault.clone(); tampered[tampered.length - 1] ^= 1;
        rejected(() -> engine.unlock(tampered, BEFORE), "inner_ciphertext_tamper_rejected");
        rejected(() -> engine.unlock(restored, "incorrect-password-only".toCharArray()), "wrong_password_rejected");
        check(expected.equalsIgnoreCase(engine.unlock(restored, BEFORE)), "unlock_account_matches");
        engine.lock(); check(!engine.isUnlocked(), "manual_lock_clears_account");
        rejected(() -> engine.address(), "locked_secret_access_rejected");
        engine.unlock(restored, BEFORE);
        byte[] changed = engine.changePassword(restored, BEFORE, AFTER);
        vault.replace(restored, changed);
        rejected(() -> vault.replace(restored, changed), "stale_password_update_rejected");
        check(!engine.isUnlocked(), "password_change_locks_wallet");
        rejected(() -> engine.unlock(vault.read(), BEFORE), "old_password_rejected");
        check(expected.equalsIgnoreCase(engine.unlock(vault.read(), AFTER)), "new_password_unlocks_same_account");
        result.put("address", expected); result.put("keystore", "AndroidKeyStore");
        result.put("hardwareBackedClaimed", false);
        Arrays.fill(restored, (byte)0); Arrays.fill(changed, (byte)0); Arrays.fill(created.vault, (byte)0);
        Arrays.fill(imported.vault, (byte)0); Arrays.fill(keyImport.vault, (byte)0); Arrays.fill(file, (byte)0);
    }
    private NetworkConfig network() {
        return new NetworkConfig(arguments.getString("chainId"), arguments.getString("evmRpc"), arguments.getString("rest"), arguments.getString("comet"));
    }
    private void transfer(AndroidVault vault, WalletEngine engine, JSONObject result) throws Exception {
        check(!engine.isUnlocked(), "new_process_starts_locked");
        String sender = engine.unlock(vault.read(), AFTER);
        NetworkConfig config = network(); RpcClient rpc = new RpcClient(config);
        String to = arguments.getString("recipient"); String amount = "1.000000000000000001";
        RpcClient.TransferQuote quote = rpc.prepareNative(sender, to, amount);
        rejected(() -> rpc.prepareNative(sender, "0x0000000000000000000000000000000000000000", amount), "zero_recipient_rejected");
        rejected(() -> rpc.prepareNative(sender, "0x0000000000000000000000000000000000000001", amount), "ethereum_precompile_rejected");
        rejected(() -> rpc.prepareNative(sender, "0x000000000000000000000000000000000000ffff", amount), "reserved_range_rejected");
        WalletEngine.Approval pending = engine.prepareNativeTransfer(config, to, amount, quote.nonce, quote.gasPrice, quote.gasLimit);
        engine.lock(); rejected(() -> engine.signTransfer(pending.id, config), "lock_invalidates_transfer");
        engine.unlock(vault.read(), AFTER);
        WalletEngine.Approval switched = engine.prepareNativeTransfer(config, to, amount, quote.nonce, quote.gasPrice, quote.gasLimit);
        NetworkConfig other = new NetworkConfig("superfast-local-999999999999999", config.evmRpc, config.rest, config.cometRpc);
        engine.selectNetwork(other);
        rejected(() -> engine.signTransfer(switched.id, config), "network_change_invalidates_transfer");
        RpcClient wrongNetwork = new RpcClient(other);
        rejected(() -> wrongNetwork.prepareNative(sender, to, amount), "rpc_identity_mismatch_rejected");
        quote = rpc.prepareNative(sender, to, amount);
        WalletEngine.Approval approved = engine.prepareNativeTransfer(config, to, amount, quote.nonce, quote.gasPrice, quote.gasLimit);
        check(approved.value.equals(new BigInteger("1000000000000000001")), "preview_preserves_18_decimals");
        rpc.recheckNative(approved);
        String raw = engine.signTransfer(approved.id, config);
        String expectedHash = WalletEngine.transactionHash(raw);
        rejected(() -> engine.signTransfer(approved.id, config), "approval_consumed_once");
        String hash = rpc.broadcastNative(raw);
        check(hash.equals(expectedHash), "broadcast_matches_local_hash");
        JSONObject receipt = null;
        for (int i=0; i<120; i++) { receipt = rpc.transactionReceipt(hash); if (receipt != null) break; Thread.sleep(500); }
        check(receipt != null && "0x1".equals(receipt.getString("status")), "native_transfer_receipt_success");
        BigInteger recipientBalance = Amounts.quantity(rpc.balance(to, "latest"));
        check(recipientBalance.equals(approved.value), "recipient_exact_balance");
        BigInteger fee = Amounts.quantity(receipt.getString("gasUsed")).multiply(Amounts.quantity(receipt.getString("effectiveGasPrice")));
        BigInteger remaining = Amounts.quantity(rpc.balance(sender, "latest"));
        check(quote.balance.subtract(remaining).equals(approved.value.add(fee)), "sender_exact_value_and_fee");
        result.put("address", sender); result.put("recipient", to); result.put("txHash", hash);
        result.put("valueAsfast", approved.value.toString()); result.put("feeAsfast", fee.toString());
        result.put("recipientBalanceAsfast", recipientBalance.toString()); result.put("block", receipt.getString("blockNumber"));
    }
    private void restart(AndroidVault vault, WalletEngine engine, JSONObject result) throws Exception {
        check(!engine.isUnlocked(), "restart_starts_locked");
        String sender = engine.unlock(vault.read(), AFTER);
        check(sender.equalsIgnoreCase(arguments.getString("address")), "restart_unlock_same_account");
        RpcClient rpc = new RpcClient(network());
        phase = "restart-public-rpc";
        rpc.evmChainId(); phase = "restart-public-rpc-rest";
        rpc.cosmosChainId(); phase = "restart-public-rpc-comet";
        rpc.cometChainId(); phase = "restart-public-rpc-receipt";
        JSONObject receipt = rpc.transactionReceipt(arguments.getString("txHash"));
        check(receipt != null && "0x1".equals(receipt.getString("status")), "restart_receipt_persisted");
        result.put("address", sender);
    }
    private static Object field(Object target, String name) throws Exception {
        Field field = target.getClass().getDeclaredField(name); field.setAccessible(true); return field.get(target);
    }
    private void lifecycle(Context context, AndroidVault vault, JSONObject result) throws Exception {
        MainActivity activity = (MainActivity) startActivitySync(new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        WalletEngine active = (WalletEngine) field(activity, "engine");
        try {
            check((activity.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0, "activity_blocks_screenshots");
            check(!active.isUnlocked(), "activity_starts_locked");
            Method dialogMethod = MainActivity.class.getDeclaredMethod("credentialDialog", String.class); dialogMethod.setAccessible(true);
            runOnMainSync(() -> { try { dialogMethod.invoke(activity, "unlock"); } catch (Exception e) { throw new RuntimeException("Cannot open test dialog"); } });
            AlertDialog dialog = (AlertDialog) field(activity, "activeDialog");
            check(dialog != null && dialog.isShowing(), "credential_dialog_opens");
            check((dialog.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0, "credential_dialog_blocks_screenshots");
            @SuppressWarnings("unchecked") List<EditText> inputs = (List<EditText>) field(activity, "secretInputs");
            EditText input = inputs.get(0);
            check(!input.isSaveEnabled() && !input.getFreezesText(), "secret_field_not_saved");
            check(input.getImportantForAutofill() == View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS, "secret_field_no_autofill");
            runOnMainSync(() -> input.setText("public-isolated-test-value"));
            active.unlock(vault.read(), AFTER);
            runOnMainSync(() -> callActivityOnStop(activity));
            check(!active.isUnlocked(), "on_stop_locks_engine");
            check(input.length() == 0 && !dialog.isShowing(), "on_stop_clears_and_closes_secrets");
            runOnMainSync(() -> callActivityOnStart(activity));
            CountDownLatch entered = new CountDownLatch(1), release = new CountDownLatch(1);
            Class<?> work = Class.forName("io.superfast.wallet.android.MainActivity$Work");
            Class<?> done = Class.forName("io.superfast.wallet.android.MainActivity$Done");
            Object operation = Proxy.newProxyInstance(work.getClassLoader(), new Class<?>[]{work}, (proxy, method, args) -> {
                entered.countDown();
                boolean ready = false; while (!ready) { try { release.await(); ready = true; } catch (InterruptedException ignored) {} }
                // Deliberately simulate a Keystore/KDF completion that ignores cancellation.
                return active.unlock(vault.read(), AFTER);
            });
            java.util.concurrent.atomic.AtomicBoolean callback = new java.util.concurrent.atomic.AtomicBoolean();
            Object completion = Proxy.newProxyInstance(done.getClassLoader(), new Class<?>[]{done}, (proxy, method, args) -> { callback.set(true); return null; });
            Method task = MainActivity.class.getDeclaredMethod("runTask", String.class, boolean.class, work, done); task.setAccessible(true);
            runOnMainSync(() -> { try { task.invoke(activity, "isolated lifecycle test", true, operation, completion); } catch (Exception e) { throw new RuntimeException("Cannot start test task"); } });
            check(entered.await(10, TimeUnit.SECONDS), "delayed_unlock_entered");
            runOnMainSync(() -> callActivityOnStop(activity)); release.countDown();
            ((ExecutorService) field(activity, "worker")).submit(() -> {}).get(90, TimeUnit.SECONDS);
            waitForIdleSync();
            check(!active.isUnlocked(), "late_background_unlock_discarded");
            check(!callback.get(), "late_secret_callback_not_displayed");
            result.put("realActivityLifecycle", true); result.put("pointerKeyboardAutomation", false);
        } finally {
            active.lock(); runOnMainSync(activity::finish); waitForIdleSync();
        }
    }
}
