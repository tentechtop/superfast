package io.superfast.wallet.android;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import io.superfast.wallet.android.core.Addresses;
import io.superfast.wallet.android.core.Amounts;
import io.superfast.wallet.android.core.NetworkConfig;
import io.superfast.wallet.android.core.Observer;
import io.superfast.wallet.android.core.WalletEngine;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** Single-wallet native UI. The core consumes a short-lived approval for each signature. */
public final class MainActivity extends Activity {
    private static final int INK = Color.rgb(25, 47, 40), GREEN = Color.rgb(19, 116, 97);
    private static final long IDLE_MS = 120000;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final WalletEngine engine = new WalletEngine();
    private final List<EditText> configurationFields = new ArrayList<>(), secretInputs = new ArrayList<>();
    private final List<TextView> secretDisplays = new ArrayList<>();
    private final List<char[]> capturedSecrets = new ArrayList<>();
    private final List<Button> operationButtons = new ArrayList<>();
    private AndroidVault vault;
    private SharedPreferences preferences;
    private EditText chainId, evmRpc, rest, cometRpc, address, recipient, amount;
    private TextView status, balance, rawBalance, observation, addressResult, walletState, txState;
    private Button createButton, importMnemonicButton, importKeyButton, unlockButton, lockButton, backupMnemonicButton, backupKeyButton, passwordButton, transferButton, useAccountButton;
    private AlertDialog activeDialog;
    private Future<?> activeTask;
    private WalletEngine.Approval pendingApproval;
    private volatile long generation;
    private volatile long taskNumber;
    private volatile boolean foreground, destroyed;
    private boolean busy, sensitiveTask;
    private final Runnable idleLock = () -> lockWallet("已因空闲超过 2 分钟锁定");

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        vault = new AndroidVault(this);
        preferences = getSharedPreferences("public_observer_configuration", MODE_PRIVATE);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        LinearLayout body = column(); body.setPadding(dp(22), dp(24), dp(22), dp(32));
        body.setSaveEnabled(false); body.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        scroll.addView(body); setContentView(scroll);
        if (android.os.Build.VERSION.SDK_INT >= 30) scroll.setOnApplyWindowInsetsListener((view, insets) -> {
            android.graphics.Insets system = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            scroll.setPadding(system.left, system.top, system.right, system.bottom); return insets;
        }); else scroll.setFitsSystemWindows(true);
        text(body, "superfast", 34, true);
        text(body, "WALLET / ANDROID · 0.2.0 钱包预览", 12, false).setTextColor(GREEN);
        text(body, "单钱包 · 原生 SFAST · 18 位精度", 14, false).setPadding(0, dp(12), 0, dp(14));
        walletState = text(body, "", 14, true);
        createButton = button(body, "创建新钱包", view -> credentialDialog("create"));
        importMnemonicButton = button(body, "导入助记词", view -> credentialDialog("mnemonic"));
        importKeyButton = button(body, "导入私钥", view -> credentialDialog("key"));
        unlockButton = button(body, "解锁钱包", view -> credentialDialog("unlock"));
        lockButton = button(body, "立即锁定", view -> lockWallet("钱包已锁定"));
        useAccountButton = button(body, "观察当前钱包余额", view -> {
            if (engine.isUnlocked()) { address.setText(engine.address()); queryBalance(true); }
        });
        backupMnemonicButton = button(body, "主动备份助记词", view -> credentialDialog("backupMnemonic"));
        backupKeyButton = button(body, "主动备份私钥", view -> credentialDialog("backupKey"));
        passwordButton = button(body, "修改钱包密码", view -> credentialDialog("password"));
        text(body, "密码至少 12 字符。只在本机加密保存，请离线备份。后台或空闲 2 分钟自动锁定；本版本是单钱包，不覆盖已有钱包。", 12, false).setPadding(0, dp(12), 0, dp(18));
        LinearLayout card = column(); card.setPadding(dp(18), dp(16), dp(18), dp(16)); card.setBackground(round(Color.WHITE, 18)); body.addView(card);
        text(card, "公开地址观察", 13, false).setTextColor(GREEN);
        balance = text(card, "— SFAST", 28, true);
        rawBalance = text(card, "主动核验网络后查询", 12, false); rawBalance.setTextIsSelectable(true);
        observation = text(card, "暂无链上观察记录", 12, false);
        status = text(body, "未连接：请配置自己的开发网络", 14, false); status.setPadding(0, dp(16), 0, dp(12));
        text(body, "网络配置", 20, true);
        text(body, "没有预设正式网络；核对 EVM、Cosmos REST 与 CometBFT 三处链 ID。", 12, false);
        chainId = publicField(body, "Cosmos 链 ID", "superfast-local-数字", "chainId");
        evmRpc = publicField(body, "EVM JSON-RPC", "http://127.0.0.1:8545", "evmRpc");
        rest = publicField(body, "Cosmos REST", "http://127.0.0.1:1317", "rest");
        cometRpc = publicField(body, "CometBFT RPC", "http://127.0.0.1:26657", "cometRpc");
        text(body, "手机 127.0.0.1 指手机自身。公网必须 HTTPS；HTTP 仅限回环或私有 IPv4。应用不启动节点或设置转发。", 12, false);
        button(body, "保存并核验网络", view -> queryBalance(false));
        address = publicField(body, "观察地址（可与钱包不同）", "0x… 或 superfast1…", "address");
        button(body, "验证并转换公开地址", view -> {
            try { Addresses account = Addresses.parse(value(address)); addressResult.setText(account.ethereum + "\n" + account.cosmos); }
            catch (Exception error) { showError("地址格式或校验和无效"); }
        });
        addressResult = text(body, "", 12, false); addressResult.setTextIsSelectable(true);
        button(body, "查询公开地址余额", view -> queryBalance(true));
        text(body, "0x 仅校验长度与格式，不验证 EIP-55 大小写；Bech32 验证完整校验和。", 12, false);
        text(body, "原生 SFAST 转账", 20, true).setPadding(0, dp(24), 0, dp(8));
        recipient = publicField(body, "收款账户", "已确认的 0x… 或 superfast1…", null);
        amount = publicField(body, "转账数量 SFAST", "普通十进制，最多 18 位小数", null);
        amount.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        transferButton = button(body, "预览转账与最高手续费", view -> prepareTransfer());
        text(body, "只向普通账户转账，不调用合约，不提供任意签名。核对完整预览后确认；60 秒未确认失效。", 12, false);
        txState = text(body, preferences.getString("lastTxMessage", "暂无本机转账记录"), 12, false); txState.setTextIsSelectable(true);
        button(body, "查询上次交易状态", view -> queryLastTransaction());
        text(body, "链 ID 一致不能替代可信节点、创世或最终性校验。本版无遥测、云备份或远程钱包接口。", 12, false).setPadding(0, dp(20), 0, 0);
        for (EditText field : configurationFields) field.addTextChangedListener(watcher(() -> {
            generation++;
            if (busy && sensitiveTask) engine.lock(); else engine.invalidateApprovals();
            clearCapturedSecrets(); pendingApproval = null; clearObservation(); refreshTransactionState(); dismissDialog();
            status.setText("输入已变化，请重新核验或预览"); status.setTextColor(INK);
        }));
        refreshTransactionState(); updateWalletControls();
    }

    private void credentialDialog(String action) {
        if (busy) return;
        boolean creating = action.equals("create") || action.equals("mnemonic") || action.equals("key");
        if (creating && vault.exists()) { showError("本机已有钱包，不能覆盖"); return; }
        boolean importing = action.equals("mnemonic") || action.equals("key"), changing = action.equals("password");
        LinearLayout layout = dialogColumn();
        if (action.equals("mnemonic")) text(layout, "仅英文 BIP39；固定路径 m/44'/60'/0'/0/0。暂不支持额外助记词口令（BIP39 passphrase）。下方钱包密码只用于本机加密。", 12, false);
        EditText source = importing ? secretField(layout, action.equals("mnemonic") ? "完整助记词（英文空格分隔）" : "64 位十六进制私钥", true) : null;
        EditText password = secretField(layout, changing ? "当前密码" : "钱包密码（12–128 字符）", false);
        EditText nextPassword = changing ? secretField(layout, "新密码（12–128 字符）", false) : null;
        EditText repeat = creating || changing ? secretField(layout, "再次输入密码", false) : null;
        String title = action.equals("create") ? "创建钱包" : action.equals("mnemonic") ? "导入助记词" : action.equals("key") ? "导入私钥" : action.equals("unlock") ? "解锁钱包" : changing ? "修改密码" : action.equals("backupKey") ? "验证密码后备份私钥" : "验证密码后备份助记词";
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(title).setView(scrollDialog(layout)).setNegativeButton("取消", null).setPositiveButton("继续", null).create();
        showSecureDialog(dialog, null);
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setFilterTouchesWhenObscured(true);
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
            char[] pass = chars(password), next = nextPassword == null ? null : chars(nextPassword), confirmation = repeat == null ? null : chars(repeat);
            char[] checked = changing ? next : pass;
            if (pass.length < 12 || pass.length > 128 || checked.length < 12 || checked.length > 128 || (confirmation != null && !Arrays.equals(checked, confirmation))) {
                wipe(pass); wipe(next); wipe(confirmation); password.setError("密码需 12–128 字符，且重复输入一致"); return;
            }
            wipe(confirmation);
            char[] imported = source == null ? null : chars(source);
            capture(pass, next, imported); dialog.dismiss();
            if (creating) runTask("正在创建加密钱包…", true, () -> {
                try {
                    if (action.equals("create")) return WalletEngine.create(pass);
                    if (action.equals("mnemonic")) return WalletEngine.importMnemonic(new String(imported).trim(), pass);
                    return WalletEngine.importPrivateKey(new String(imported).trim(), pass);
                } finally { release(pass, next, imported); }
            }, created -> { if (action.equals("create")) confirmNewBackup(created); else persistNewWallet(created.vault); });
            else if (action.equals("unlock")) runTask("正在解锁…", true, () -> {
                byte[] inner = null;
                try { inner = vault.read(); return engine.unlock(inner, pass); } finally { release(pass, next, imported); wipe(inner); }
            }, account -> { status.setText("钱包已解锁"); status.setTextColor(GREEN); updateWalletControls(); resetIdle(); });
            else if (changing) {
                pendingApproval = null; engine.invalidateApprovals();
                runTask("正在更新密码…", true, () -> {
                    final char[] oldCopy, newCopy;
                    synchronized (capturedSecrets) {
                        if (!capturedSecrets.contains(pass) || !capturedSecrets.contains(next)) throw new IllegalStateException("密码更新已取消");
                        oldCopy = pass.clone(); newCopy = next.clone();
                    }
                    byte[] inner = null, changed = null;
                    try {
                        inner = vault.read(); changed = engine.changePassword(inner, oldCopy, newCopy);
                        VaultReplacement replacement = new VaultReplacement(inner, changed);
                        inner = null; changed = null; return replacement;
                    } finally { wipe(oldCopy); wipe(newCopy); release(pass, next, imported); wipe(inner); wipe(changed); }
                }, replacement -> {
                    // runTask has checked foreground/generation/taskId on this same UI thread.
                    // No lifecycle or input callback can interleave the atomic commit below.
                    try { vault.replace(replacement.expected, replacement.changed); lockWallet("密码已更新，请使用新密码解锁"); }
                    catch (Exception error) { lockWallet("密码更新未完成，请重新解锁核对"); }
                    finally { replacement.clear(); }
                });
            } else runTask("正在验证备份权限…", true, () -> {
                byte[] inner = null;
                try { inner = vault.read(); return action.equals("backupKey") ? WalletEngine.exportPrivateKey(inner, pass) : WalletEngine.backupMnemonic(inner, pass); }
                finally { release(pass, next, imported); wipe(inner); }
            }, secret -> displayBackup(secret, action.equals("backupKey") ? "私钥 · 仅本次显示" : "助记词 · 仅本次显示"));
        });
    }

    private void confirmNewBackup(WalletEngine.CreatedWallet created) {
        if (!foreground || destroyed) { wipe(created.vault); return; }
        LinearLayout layout = dialogColumn();
        text(layout, "请离线抄写。此时尚未保存钱包，取消或退到后台会放弃本次创建。", 13, false);
        TextView phrase = secretText(layout, created.mnemonic);
        String[] words = created.mnemonic.split(" ");
        EditText third = secretField(layout, "输入第 3 个单词确认备份", false), last = secretField(layout, "输入最后 1 个单词确认备份", false);
        CheckBox checked = new CheckBox(this); checked.setText("我已离线备份，知晓本机密码不能恢复助记词"); checked.setFilterTouchesWhenObscured(true); layout.addView(checked);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("先备份，再保存钱包").setView(scrollDialog(layout)).setNegativeButton("放弃创建", null).setPositiveButton("完成备份并保存", null).create();
        showSecureDialog(dialog, () -> { wipe(created.vault); phrase.setText(""); Arrays.fill(words, ""); });
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setFilterTouchesWhenObscured(true);
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
            if (!checked.isChecked() || !words[2].equals(value(third)) || !words[words.length - 1].equals(value(last))) { third.setError("请核对指定单词并确认已备份"); return; }
            byte[] inner = created.vault.clone(); dialog.dismiss(); persistNewWallet(inner);
        });
    }

    private void persistNewWallet(byte[] inner) {
        try {
            if (!foreground || destroyed || busy) return;
            // Called only by a current result or the foreground backup-confirmation button.
            // The encrypted, small AtomicFile commit must not run later on a cancelled worker.
            vault.create(inner); lockWallet("钱包已加密保存，请解锁后使用");
        } catch (Exception error) { showError("钱包保存未完成；已有钱包不会被覆盖"); }
        finally { wipe(inner); }
    }

    private void displayBackup(String secret, String title) {
        LinearLayout layout = dialogColumn();
        text(layout, "只在此窗口显示，60 秒后关闭。请离线备份，不要分享给他人。", 13, false);
        TextView display = secretText(layout, secret);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(title).setView(scrollDialog(layout)).setPositiveButton("已备份，关闭", null).create();
        showSecureDialog(dialog, () -> display.setText(""));
        handler.postDelayed(() -> { if (activeDialog == dialog) dialog.dismiss(); }, 60000);
    }

    private void queryBalance(boolean includeBalance) {
        if (busy) return;
        try {
            NetworkConfig config = config(); Addresses account = includeBalance ? Addresses.parse(value(address)) : null;
            savePublicConfiguration(config); clearObservation();
            runTask("正在核验网络并查询…", false, () -> {
                RpcClient reader = new RpcClient(config);
                if (includeBalance) return Observer.read(config, account, reader);
                Observer.verify(config, reader); return null;
            }, snapshot -> {
                status.setText("三处链 ID 一致 · " + config.cosmosChainId + "\nEVM ID " + config.evmChainId); status.setTextColor(GREEN);
                if (snapshot != null) {
                    balance.setText(Amounts.formatSfast(snapshot.balance) + " SFAST"); rawBalance.setText(snapshot.balance + " asfast");
                    observation.setText("区块 " + snapshot.height + " · " + account.ethereum); addressResult.setText(account.ethereum + "\n" + account.cosmos);
                }
            });
        } catch (Exception error) { showError("网络配置或观察地址无效"); }
    }

    private void prepareTransfer() {
        if (busy || !engine.isUnlocked()) { showError("请先解锁钱包"); return; }
        try {
            NetworkConfig config = config(); String from = engine.address(), to = Addresses.parse(value(recipient)).ethereum, value = value(amount);
            Amounts.parseSfast(value); engine.selectNetwork(config); savePublicConfiguration(config);
            long session = engine.sessionVersion();
            runTask("正在核验链、余额、nonce 与手续费…", false, () -> {
                RpcClient.TransferQuote quote = new RpcClient(config).prepareNative(from, to, value);
                synchronized (engine) {
                    if (!engine.isSessionActive(session)) throw new IllegalStateException("会话已变化");
                    return engine.prepareNativeTransfer(config, to, value, quote.nonce, quote.gasPrice, quote.gasLimit);
                }
            }, approval -> confirmTransfer(config, approval));
        } catch (Exception error) { showError("网络、收款地址或金额无效；金额需普通十进制最多 18 位小数"); }
    }

    private void confirmTransfer(NetworkConfig config, WalletEngine.Approval approval) {
        pendingApproval = approval;
        LinearLayout layout = dialogColumn();
        text(layout, "发送账户\n" + approval.from + "\n\n收款账户\n" + approval.to + "\n\nCosmos 链\n" + approval.cosmosChainId + "\nEVM Chain ID " + approval.chainId
            + "\n\n金额 " + Amounts.formatSfast(approval.value) + " SFAST\n" + approval.value + " asfast"
            + "\n\nGas 上限 " + approval.gasLimit + "\nGas 单价 " + approval.gasPrice + " asfast\n最高手续费 " + Amounts.formatSfast(approval.maxFee) + " SFAST"
            + "\n最大总扣款 " + Amounts.formatSfast(approval.value.add(approval.maxFee)) + " SFAST\nNonce " + approval.nonce + "\n\nRPC " + config.evmRpc + "\n仅普通账户原生转账，无合约数据。", 13, false);
        boolean[] confirmed = {false};
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("确认本笔转账 · 60 秒内有效").setView(scrollDialog(layout)).setNegativeButton("取消", null).setPositiveButton("确认并签名发送", null).create();
        showSecureDialog(dialog, () -> { if (!confirmed[0] && pendingApproval == approval) { pendingApproval = null; engine.invalidateApprovals(); } });
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setFilterTouchesWhenObscured(true);
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
            if (pendingApproval != approval || !foreground || !engine.isUnlocked()) { dialog.dismiss(); showError("审批已失效，请重新预览"); return; }
            confirmed[0] = true; pendingApproval = null; dialog.dismiss(); long session = engine.sessionVersion();
            runTask("正在复核审批并发送…", false, () -> {
                RpcClient client = new RpcClient(config); client.recheckNative(approval);
                if (!engine.isSessionActive(session) || !foreground) throw new IllegalStateException("钱包会话已变化");
                String raw = engine.signTransfer(approval.id, config), hash = WalletEngine.transactionHash(raw);
                preferences.edit().putString("lastTxHash", hash).putString("lastTxNetwork", binding(config)).putString("lastTxMessage", "已签名，待查询链上结果：\n" + hash).apply();
                if (!engine.isSessionActive(session) || !foreground) throw new IllegalStateException("发送前会话已失效");
                client.broadcastNative(raw); return hash;
            }, hash -> {
                String message = "已广播，等待链上确认：\n" + hash; txState.setText(message); preferences.edit().putString("lastTxMessage", message).apply();
                status.setText("节点已接收交易，请查询回执"); status.setTextColor(GREEN); queryLastTransaction();
            });
        });
        handler.postDelayed(() -> { if (activeDialog == dialog) { dialog.dismiss(); showError("预览已过期，请重新生成"); } }, 60000);
    }

    private void queryLastTransaction() {
        if (busy) return;
        try {
            NetworkConfig config = config(); String hash = preferences.getString("lastTxHash", "");
            if (hash.isEmpty() || !binding(config).equals(preferences.getString("lastTxNetwork", ""))) { showError("当前网络没有可查询的本机交易哈希"); return; }
            runTask("正在查询交易回执…", false, () -> new RpcClient(config).transactionReceipt(hash), receipt -> {
                String message;
                if (receipt == null) message = "暂未查到回执，请稍后再次查询；不要重复发送。\n" + hash;
                else try {
                    boolean success = Amounts.quantity(receipt.getString("status")).equals(BigInteger.ONE);
                    message = (success ? "链上执行成功" : "链上执行失败，可能仍有手续费") + " · 区块 " + Amounts.quantity(receipt.getString("blockNumber")) + "\n" + hash;
                } catch (Exception error) { showError("交易回执无效"); return; }
                txState.setText(message); preferences.edit().putString("lastTxMessage", message).apply();
            });
        } catch (Exception error) { showError("请配置与上次交易一致的网络"); }
    }

    private interface Work<T> { T run() throws Exception; }
    private interface Done<T> { void accept(T result); }
    private <T> void runTask(String label, boolean sensitive, Work<T> task, Done<T> done) {
        if (busy || !foreground || destroyed) return;
        busy = true; sensitiveTask = sensitive; long epoch = generation, taskId = ++taskNumber;
        status.setText(label); status.setTextColor(INK); updateWalletControls(); resetIdle();
        activeTask = worker.submit(() -> {
            try {
                if (!currentTask(epoch, taskId)) return;
                T result = task.run();
                // A lock can happen before unlock() starts (for example during a Keystore read).
                // Do this on the serial worker before a newer task can install its own session.
                if (!currentTask(epoch, taskId)) { if (sensitive) engine.lock(); discard(result); return; }
                runOnUiThread(() -> {
                    if (!currentTask(epoch, taskId)) { if (sensitive && taskId == taskNumber) engine.lock(); discard(result); return; }
                    busy = false; updateWalletControls(); done.accept(result);
                });
            } catch (Exception error) {
                if (sensitive && !currentTask(epoch, taskId)) engine.lock();
                runOnUiThread(() -> {
                    if (destroyed || !foreground || epoch != generation || taskId != taskNumber) return;
                    busy = false; engine.invalidateApprovals(); pendingApproval = null; updateWalletControls();
                    showError(sensitive ? "密码、导入内容或设备密钥校验未通过；已有钱包不被覆盖。私钥导入的钱包无助记词。" : safeMessage(error));
                    refreshTransactionState();
                });
            } finally {
                runOnUiThread(() -> { if (!destroyed && taskId == taskNumber && epoch != generation) { busy = false; updateWalletControls(); } });
            }
        });
    }

    private boolean currentTask(long epoch, long taskId) { return !destroyed && foreground && epoch == generation && taskId == taskNumber; }

    private static final class VaultReplacement {
        final byte[] expected, changed;
        VaultReplacement(byte[] expected, byte[] changed) { this.expected = expected; this.changed = changed; }
        void clear() { wipe(expected); wipe(changed); }
    }
    private static void discard(Object result) { if (result instanceof WalletEngine.CreatedWallet) wipe(((WalletEngine.CreatedWallet) result).vault); else if (result instanceof VaultReplacement) ((VaultReplacement) result).clear(); else if (result instanceof byte[]) wipe((byte[]) result); }
    private String safeMessage(Exception error) { String value = error.getMessage(); return value == null || value.length() > 160 ? "操作未完成，请重新核验网络和钱包状态" : value; }
    private NetworkConfig config() { return new NetworkConfig(value(chainId), value(evmRpc), value(rest), value(cometRpc)); }
    private static String binding(NetworkConfig config) { return config.cosmosChainId + "\n" + config.evmRpc + "\n" + config.rest + "\n" + config.cometRpc; }
    private void refreshTransactionState() {
        if (txState == null) return;
        try {
            NetworkConfig current = config();
            if (binding(current).equals(preferences.getString("lastTxNetwork", ""))) {
                txState.setText(current.cosmosChainId + "\n" + preferences.getString("lastTxMessage", "暂无本机转账记录")); return;
            }
        } catch (RuntimeException ignored) { /* An incomplete edited network cannot own an old result. */ }
        txState.setText("当前网络暂无本机转账记录；请先核验网络");
    }
    private void savePublicConfiguration(NetworkConfig config) { preferences.edit().putString("chainId", config.cosmosChainId).putString("evmRpc", config.evmRpc).putString("rest", config.rest).putString("cometRpc", config.cometRpc).putString("address", value(address)).apply(); }
    private void clearObservation() { if (balance != null) { balance.setText("— SFAST"); rawBalance.setText("需要重新核验并查询"); observation.setText("暂无当前输入的链上观察记录"); if (addressResult != null) addressResult.setText(""); } }
    private void showError(String message) { status.setText("未完成：" + message); status.setTextColor(Color.rgb(151, 62, 46)); }
    private void updateWalletControls() {
        if (walletState == null || transferButton == null) return;
        boolean exists = vault.exists(), unlocked = engine.isUnlocked();
        for (Button button : operationButtons) button.setEnabled(!busy);
        createButton.setEnabled(!busy && !exists); importMnemonicButton.setEnabled(!busy && !exists); importKeyButton.setEnabled(!busy && !exists);
        unlockButton.setEnabled(!busy && exists && !unlocked); lockButton.setEnabled(unlocked || activeDialog != null || busy);
        backupMnemonicButton.setEnabled(!busy && exists && unlocked); backupKeyButton.setEnabled(!busy && exists && unlocked); passwordButton.setEnabled(!busy && exists && unlocked);
        transferButton.setEnabled(!busy && unlocked); useAccountButton.setEnabled(!busy && unlocked);
        walletState.setText(unlocked ? "已解锁\n" + engine.address() : exists ? "已保存加密钱包 · 当前锁定" : "尚未创建或导入钱包");
    }
    private void lockWallet(String reason) {
        generation++; taskNumber++; pendingApproval = null; engine.lock();
        if (activeTask != null) activeTask.cancel(true);
        busy = false; clearCapturedSecrets(); dismissDialog(); clearSecrets(); handler.removeCallbacks(idleLock);
        if (status != null) { status.setText(reason); status.setTextColor(INK); updateWalletControls(); }
    }
    private void resetIdle() { handler.removeCallbacks(idleLock); if (foreground && (engine.isUnlocked() || activeDialog != null || busy)) handler.postDelayed(idleLock, IDLE_MS); }
    @Override public void onUserInteraction() { super.onUserInteraction(); resetIdle(); }
    @Override protected void onStart() { super.onStart(); foreground = true; refreshTransactionState(); updateWalletControls(); resetIdle(); }
    @Override protected void onStop() { foreground = false; lockWallet("进入后台，钱包已锁定"); super.onStop(); }
    @Override protected void onDestroy() { destroyed = true; foreground = false; lockWallet("钱包已锁定"); handler.removeCallbacksAndMessages(null); worker.shutdownNow(); super.onDestroy(); }
    @Override protected void onSaveInstanceState(Bundle state) { super.onSaveInstanceState(state); }

    private void showSecureDialog(AlertDialog dialog, Runnable afterDismiss) {
        List<EditText> ownedInputs = new ArrayList<>(secretInputs);
        List<TextView> ownedDisplays = new ArrayList<>(secretDisplays);
        dismissDialog(); activeDialog = dialog;
        dialog.setOnDismissListener(ignored -> {
            if (activeDialog == dialog) activeDialog = null;
            for (EditText input : ownedInputs) input.getText().clear();
            for (TextView display : ownedDisplays) display.setText("");
            secretInputs.removeAll(ownedInputs); secretDisplays.removeAll(ownedDisplays);
            if (afterDismiss != null) afterDismiss.run(); updateWalletControls();
        });
        if (dialog.getWindow() != null) dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show(); if (dialog.getWindow() != null) dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE); resetIdle();
    }
    private void dismissDialog() { if (activeDialog != null) { AlertDialog previous = activeDialog; activeDialog = null; previous.dismiss(); } }
    private void clearSecrets() { for (EditText input : secretInputs) input.getText().clear(); secretInputs.clear(); for (TextView view : secretDisplays) view.setText(""); secretDisplays.clear(); }
    private TextView secretText(LinearLayout parent, String value) {
        TextView view = text(parent, value, 17, true); view.setTextIsSelectable(false); view.setSaveEnabled(false); view.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO); view.setLongClickable(false); secretDisplays.add(view); return view;
    }
    private EditText secretField(LinearLayout parent, String hint, boolean multiline) {
        EditText field = new EditText(this); field.setHint(hint); field.setTextSize(14); field.setSingleLine(!multiline);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS | (multiline ? InputType.TYPE_TEXT_FLAG_MULTI_LINE : 0));
        field.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING | EditorInfo.IME_ACTION_DONE);
        field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS); field.setSaveEnabled(false); field.setFreezesText(false); field.setLongClickable(false); field.setTextIsSelectable(false); field.setFilterTouchesWhenObscured(true);
        field.addTextChangedListener(watcher(this::resetIdle)); parent.addView(field, new LinearLayout.LayoutParams(-1, -2)); secretInputs.add(field); return field;
    }
    private static char[] chars(EditText field) { Editable text = field.getText(); char[] chars = new char[text.length()]; text.getChars(0, text.length(), chars, 0); return chars; }
    private static void wipe(char[] value) { if (value != null) Arrays.fill(value, '\0'); }
    private static void wipe(byte[] value) { if (value != null) Arrays.fill(value, (byte) 0); }
    private void capture(char[]... values) { synchronized (capturedSecrets) { for (char[] value : values) if (value != null) capturedSecrets.add(value); } }
    private void release(char[]... values) { synchronized (capturedSecrets) { for (char[] value : values) { wipe(value); capturedSecrets.remove(value); } } }
    private void clearCapturedSecrets() { synchronized (capturedSecrets) { for (char[] value : capturedSecrets) wipe(value); capturedSecrets.clear(); } }
    private TextWatcher watcher(Runnable action) { return new TextWatcher() { public void beforeTextChanged(CharSequence s, int start, int count, int after) {} public void onTextChanged(CharSequence s, int start, int before, int count) { action.run(); } public void afterTextChanged(Editable e) {} }; }
    private String value(EditText field) { return field.getText().toString().trim(); }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private LinearLayout column() { LinearLayout view = new LinearLayout(this); view.setOrientation(LinearLayout.VERTICAL); return view; }
    private LinearLayout dialogColumn() { LinearLayout view = column(); view.setPadding(dp(22), dp(12), dp(22), dp(12)); view.setSaveEnabled(false); return view; }
    private ScrollView scrollDialog(LinearLayout content) { ScrollView scroll = new ScrollView(this); scroll.setSaveEnabled(false); scroll.addView(content); return scroll; }
    private GradientDrawable round(int color, int radius) { GradientDrawable shape = new GradientDrawable(); shape.setColor(color); shape.setCornerRadius(dp(radius)); return shape; }
    private TextView text(LinearLayout parent, String value, int size, boolean bold) { TextView view = new TextView(this); view.setText(value); view.setTextSize(size); view.setTextColor(INK); view.setLineSpacing(dp(3), 1); if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD); parent.addView(view, new LinearLayout.LayoutParams(-1, -2)); return view; }
    private EditText publicField(LinearLayout parent, String label, String hint, String key) {
        TextView caption = text(parent, label, 13, true); caption.setPadding(0, dp(14), 0, dp(5));
        EditText input = new EditText(this); input.setSingleLine(true); input.setTextSize(14); input.setTextColor(INK);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        input.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO); input.setSaveEnabled(false); input.setFreezesText(false); input.setHint(hint); input.setText(key == null ? "" : preferences.getString(key, ""));
        input.setPadding(dp(12), dp(12), dp(12), dp(12)); input.setBackground(round(Color.WHITE, 10)); parent.addView(input, new LinearLayout.LayoutParams(-1, -2)); configurationFields.add(input); return input;
    }
    private Button button(LinearLayout parent, String label, View.OnClickListener action) { Button button = new Button(this); button.setText(label); button.setAllCaps(false); button.setFilterTouchesWhenObscured(true); button.setOnClickListener(action); LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2); params.topMargin = dp(8); parent.addView(button, params); operationButtons.add(button); return button; }
}
