package com.superfast.walletcustody;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.Build;
import android.os.Bundle;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.Arrays;

/** Internal unexported native page. No product bridge is enabled in this batch.
 * Never accepts/replies with material, IDs or confirmation handles in Intents.
 * Custom canvas inputs + keyboard have no IME, text selection, autofill, saved
 * state or clipboard interface. VM/Canvas/OS internal copies cannot be promised erased. */
public final class ProtectedCustodyActivity extends Activity implements NativeCustodyOwner.Screen {
  private static final int BG = 0xff080d0e, FG = 0xffebf2e8, GREEN = 0xffbbff28;
  private LinearLayout body, keys;
  private TextView status;
  private NativeCustodyOwner owner;
  private SecretField mnemonic, passphrase, index, backup, check, unicode;
  private SecretField active;
  private byte[] publicPlan;
  private boolean importing, receiverRegistered, unicodeMode;
  private final BroadcastReceiver screenOff = new BroadcastReceiver() {
    @Override public void onReceive(Context context, Intent intent) { revoke("LOCKED"); }
  };
  @Override public void onCreate(Bundle saved) {
    super.onCreate(null);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
    if (Build.VERSION.SDK_INT >= 31) getWindow().setHideOverlayWindows(true);
    ScrollView scroll = new ScrollView(this);
    scroll.setBackgroundColor(BG); scroll.setSaveEnabled(false);
    scroll.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    if (Build.VERSION.SDK_INT >= 29) scroll.setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS);
    body = new LinearLayout(this); body.setOrientation(LinearLayout.VERTICAL); body.setPadding(dp(22), dp(30), dp(22), dp(22));
    scroll.addView(body); setContentView(scroll);
    scroll.setOnApplyWindowInsetsListener((view, insets) -> {
      if (Build.VERSION.SDK_INT >= 30) {
        android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
        body.setPadding(dp(22) + bars.left, dp(18) + bars.top, dp(22) + bars.right, dp(18) + bars.bottom);
      }
      return insets;
    });
    if (Build.VERSION.SDK_INT >= 33) registerReceiver(screenOff, new IntentFilter(Intent.ACTION_SCREEN_OFF), Context.RECEIVER_NOT_EXPORTED);
    else registerReceiver(screenOff, new IntentFilter(Intent.ACTION_SCREEN_OFF));
    receiverRegistered = true;
    if (saved != null) { status("CANCELLED"); return; }
    title("钱包"); label("BIP39 English · secp256k1");
    KeyguardManager keyguard = getSystemService(KeyguardManager.class);
    if (Build.VERSION.SDK_INT < 30 || keyguard == null || !keyguard.isDeviceSecure() || keyguard.isDeviceLocked()) {
      status("DEVICE_LOCK_REQUIRED"); return;
    }
    action("创建钱包", () -> start(false)); action("导入钱包", () -> start(true));
  }
  private void start(boolean imported) {
    if (owner != null) return;
    importing = imported; clearPage(); title(imported ? "导入钱包" : "创建钱包");
    try {
      owner = new NativeCustodyOwner(this, this, imported);
      if (imported) importPage(); else status("PREPARING");
    } catch (Exception | LinkageError failure) { status("UNAVAILABLE"); }
  }
  private void importPage() {
    label("英文助记词"); mnemonic = field(false, false);
    label("附加口令（可留空）"); passphrase = field(true, false);
    label("精确索引"); index = field(false, true); index.buffer.append('0');
    active = mnemonic; keyboard("abcdefghijklmnopqrstuvwxyz");
    action("恢复地址", () -> {
      byte[] words = null, pass = null;
      try {
        long exact = index.buffer.unsignedNumber(10, 2147483647L);
        if (exact < 0) { status("INDEX"); return; }
        words = mnemonic.buffer.utf8(); pass = passphrase.buffer.utf8();
        owner.importInput(words, pass, exact); words = null; pass = null;
        clearSecrets(); status("PREPARING");
      } catch (Exception failure) { revoke("INPUT"); }
      finally { if (words != null) Arrays.fill(words, (byte) 0); if (pass != null) Arrays.fill(pass, (byte) 0); }
    });
    cancelButton();
  }
  @Override public void preview(byte[] plan, boolean imported) {
    if (isDestroyed() || isFinishing()) return;
    publicPlan = plan.clone(); clearPage(); title(imported ? "核对恢复地址" : "核对钱包");
    label("BIP39 English · BIP32 / secp256k1");
    long exact = 0; for (int i = 0; i < 4; ++i) exact |= (plan[48 + i] & 255L) << (8 * i);
    // Identity layout: profile32/index4/pub65/address20 after walletID16.
    label("m/44'/60'/0'/0/" + exact);
    label("0x" + hex(plan, 117, 20));
    label("Profile " + hex(plan, 16, 32));
    action(imported ? "核对地址并保存" : "查看助记词", imported ? () -> owner.commitReviewed() : () -> owner.showBackup());
    cancelButton();
  }
  @Override public void backup(byte[] words) throws Exception {
    clearPage(); title("备份助记词"); label("离线保存，下一步核对。");
    backup = field(false, false); backup.readOnly = true; backup.numberedWords = true; backup.buffer.replaceUtf8(words); backup.refresh();
    action("已保存，开始核对", () -> owner.hideBackup()); cancelButton();
  }
  @Override public void challenge(int[] positions) {
    clearPage(); title("核对备份");
    label("按顺序输入第 " + positions[0] + "、" + positions[1] + "、" + positions[2] + " 个词，以空格分隔。");
    check = field(false, false); active = check; keyboard("abcdefghijklmnopqrstuvwxyz");
    action("核对", () -> { try { owner.verifyBackup(check.buffer.utf8()); } catch (Exception failure) { revoke("INPUT"); } });
    cancelButton();
  }
  @Override public void readyForCommit() {
    clearPage(); title("备份已核对");
    label("0x" + hex(publicPlan, 117, 20)); action("验证身份并保存", () -> owner.commitReviewed()); cancelButton();
  }
  @Override public void status(String code) {
    if (isDestroyed()) return;
    if (status == null) { status = label(""); }
    String text;
    switch (code) {
      case "DEVICE_LOCK_REQUIRED": text = "需先启用系统安全锁"; break;
      case "PREPARING": text = "正在准备"; break;
      case "AUTH_PREPARING": text = "正在准备身份验证"; break;
      case "AUTH_RETRY": text = "请重试系统身份验证"; break;
      case "SAVING": text = "正在保存"; break;
      case "BACKUP_MISMATCH": text = "备份不匹配，本次已取消"; break;
      case "INDEX": text = "请输入 0–2147483647 的索引"; break;
      case "INPUT_TOO_LONG": text = "输入过长"; break;
      case "INVALID_CHARACTER": text = "字符无效"; break;
      case "OUTCOME_REVIEW_REQUIRED": text = "保存结果待核查，请勿重试"; break;
      case "CANCELLED": case "LOCKED": case "EXPIRED": text = "本次已取消，请重新进入"; break;
      default: text = "本次未完成 · " + code;
    }
    status.setText(text);
  }
  @Override public void published(VaultPublicationResult result) {
    if (isDestroyed()) return;
    clearPage(); title("本机保存结果");
    if (result.outcome() == VaultPublicationResult.DURABLE) label("密文已保存；链上账户尚未激活。");
    else if (result.outcome() == VaultPublicationResult.CONFLICT) label("已有记录，未覆盖。请核查现有钱包。");
    else if (result.requiresObservation()) label("保存结果待核查，请勿重试。");
    else label("未保存 · " + result.errorCode());
    action("关闭", this::finish);
  }
  @Override public void clearSecrets() {
    for (SecretField f : new SecretField[]{mnemonic, passphrase, index, backup, check, unicode}) if (f != null) { f.buffer.clear(); f.refresh(); }
    active = null; unicodeMode = false;
    if (keys != null) { keys.setVisibility(View.GONE); keys.removeAllViews(); }
  }
  private void clearPage() {
    clearSecrets(); body.removeAllViews(); status = null; keys = null;
    mnemonic = passphrase = index = backup = check = unicode = null;
  }
  private void revoke(String code) { if (owner != null) owner.invalidate(code); else { clearSecrets(); status(code); } }
  @Override protected void onPause() { revoke("CANCELLED"); super.onPause(); }
  @Override protected void onStop() { revoke("CANCELLED"); super.onStop(); }
  @Override protected void onUserLeaveHint() { revoke("CANCELLED"); super.onUserLeaveHint(); }
  @Override public void onWindowFocusChanged(boolean focus) {
    super.onWindowFocusChanged(focus);
    // Only our already-started system prompt owns expected focus loss. Pause,
    // stop, HOME, screen-off and native deadline still unconditionally revoke.
    if (!focus && owner != null && !owner.authenticating()) revoke("CANCELLED");
  }
  @Override protected void onNewIntent(Intent intent) { revoke("CANCELLED"); super.onNewIntent(intent); }
  @Override public void onBackPressed() { revoke("CANCELLED"); finish(); }
  @Override protected void onSaveInstanceState(Bundle out) { revoke("CANCELLED"); /* no secret/view state saved */ }
  @Override protected void onDestroy() {
    if (owner != null) owner.close(); clearSecrets();
    if (receiverRegistered) unregisterReceiver(screenOff);
    super.onDestroy();
  }
  private void cancelButton() { action("取消", () -> { revoke("CANCELLED"); finish(); }); }
  private void title(String text) { TextView view = label(text); view.setTextSize(24); view.setTextColor(GREEN); }
  private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
  private TextView label(String text) { TextView view = new TextView(this); view.setText(text); view.setTextColor(FG); view.setTextSize(15); view.setPadding(0, dp(12), 0, dp(12)); view.setSaveEnabled(false); body.addView(view); return view; }
  private void action(String text, Runnable run) { Button button = button(text); button.setOnClickListener(v -> { if (hasWindowFocus()) run.run(); }); body.addView(button); }
  private Button button(String text) {
    Button button = new Button(this); button.setText(text); button.setTextColor(GREEN); button.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xff18221b)); button.setMinHeight(dp(48));
    button.setFilterTouchesWhenObscured(true); button.setSaveEnabled(false); return button;
  }
  @Override public boolean dispatchTouchEvent(MotionEvent event) {
    if ((event.getFlags() & (MotionEvent.FLAG_WINDOW_IS_OBSCURED | MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED)) != 0) { revoke("CANCELLED"); return false; }
    return super.dispatchTouchEvent(event);
  }
  private SecretField field(boolean masked, boolean numeric) {
    SecretField field = new SecretField(this, masked, numeric); body.addView(field, new LinearLayout.LayoutParams(-1, -2));
    field.setOnClickListener(v -> { if (!field.readOnly) { active = field; unicodeMode = false; keyboard(numeric ? "0123456789" : "abcdefghijklmnopqrstuvwxyz"); } }); return field;
  }
  private void keyboard(String alphabet) {
    if (keys == null) { keys = new LinearLayout(this); keys.setOrientation(LinearLayout.VERTICAL); body.addView(keys); }
    keys.setVisibility(View.VISIBLE); keys.removeAllViews();
    LinearLayout row = null;
    for (int i = 0; i < alphabet.length(); ++i) {
      if (i % 7 == 0) { row = new LinearLayout(this); keys.addView(row); }
      final char key = alphabet.charAt(i); Button button = button(Character.toString(key));
      button.setOnClickListener(v -> { if (hasWindowFocus()) appendActive(key); });
      row.addView(button, new LinearLayout.LayoutParams(0, dp(48), 1));
    }
    LinearLayout control = new LinearLayout(this); keys.addView(control);
    keyAction(control, "空格", () -> { if (active != null) { if (active.numeric) status("INVALID_CHARACTER"); else appendActive(' '); } });
    keyAction(control, "⌫", () -> { if (active != null) active.buffer.backspace(); });
    if (active == passphrase || unicodeMode) {
      keyAction(control, "Aa", () -> keyboard("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()-_=+[]{}:;,.?/\\'\"`~|<>"));
      keyAction(control, "U+", () -> {
        if (unicode == null) { unicode = field(true, false); unicode.readOnly = true; }
        unicode.buffer.clear(); active = unicode; unicodeMode = true; keyboard("0123456789abcdef");
        keyAction(keys, "插入字符", () -> {
          long code = unicode.buffer.unsignedNumber(16, 0x10ffff);
          if (code < 0 || code >= 0xd800 && code <= 0xdfff) { status("INVALID_CHARACTER"); return; }
          if (!passphrase.buffer.append((int) code)) { status("INPUT_TOO_LONG"); return; }
          unicode.buffer.clear(); active = passphrase; unicodeMode = false; keyboard("abcdefghijklmnopqrstuvwxyz");
        });
      });
    }
  }
  private void appendActive(int codePoint) {
    if (active == null) return;
    if (!active.buffer.append(codePoint)) { status("INPUT_TOO_LONG"); return; }
    active.refresh();
  }
  private void keyAction(LinearLayout parent, String text, Runnable run) { Button button = button(text); button.setOnClickListener(v -> { if (hasWindowFocus()) { run.run(); if (active != null) active.refresh(); } }); parent.addView(button, parent.getOrientation() == LinearLayout.HORIZONTAL ? new LinearLayout.LayoutParams(0, dp(48), 1) : new LinearLayout.LayoutParams(-1, dp(48))); }
  private static String hex(byte[] bytes, int start, int count) { char[] chars = new char[count * 2]; final char[] digits = "0123456789abcdef".toCharArray(); for (int i = 0; i < count; ++i) { int b = bytes[start + i] & 255; chars[i * 2] = digits[b >>> 4]; chars[i * 2 + 1] = digits[b & 15]; } return new String(chars); } // public identity only.
  private static final class SecretField extends View {
    final SecretBuffer buffer = new SecretBuffer(); final boolean masked, numeric; boolean readOnly, numberedWords;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float density;
    SecretField(Context context, boolean masked, boolean numeric) {
      super(context); this.masked = masked; this.numeric = numeric;
      density = getResources().getDisplayMetrics().density;
      setBackgroundColor(0xff14201a); setSaveEnabled(false); setFilterTouchesWhenObscured(true);
      setImportantForAutofill(IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
      setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
      if (Build.VERSION.SDK_INT >= 29) setImportantForContentCapture(IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS);
      paint.setTextSize(16 * getResources().getDisplayMetrics().scaledDensity); paint.setColor(FG); setClickable(true);
    }
    @Override protected void onDraw(Canvas canvas) {
      super.onDraw(canvas);
      buffer.draw((chars, length) -> {
        float line = paint.getFontSpacing() * 1.3f;
        if (numberedWords) {
          int columns = getWidth() / density >= 300 ? 2 : 1, word = 0, begin = 0;
          for (int i = 0; i <= length; ++i) if (i == length || chars[i] == ' ') {
            float x = 12 * density + (word % columns) * (getWidth() / (float) columns), y = line + (word / columns) * line;
            canvas.drawText(Integer.toString(word + 1) + ".", x, y, paint); // public ordinal only.
            canvas.drawText(chars, begin, i - begin, x + 28 * density, y, paint); ++word; begin = i + 1;
          }
          return;
        }
        float x = 12 * density, y = line;
        for (int i = 0; i < length; ) {
          int n = Character.isHighSurrogate(chars[i]) && i + 1 < length ? 2 : 1;
          float width = masked ? 10 * density : paint.measureText(chars, i, n);
          if (x + width > getWidth() - 12 * density) { x = 12 * density; y += line; }
          if (masked) canvas.drawCircle(x + 4 * density, y - 5 * density, 2 * density, paint); else canvas.drawText(chars, i, n, x, y, paint);
          x += width; i += n;
        }
      });
    }
    void refresh() { requestLayout(); invalidate(); }
    @Override protected void onMeasure(int widthSpec, int heightSpec) {
      final int width = View.MeasureSpec.getSize(widthSpec);
      final float line = paint.getFontSpacing() * 1.3f;
      final float[] extent = {12 * density, line + 16 * density};
      buffer.draw((chars, length) -> {
        if (numberedWords) {
          int count = 1; for (int i = 0; i < length; ++i) if (chars[i] == ' ') ++count;
          int columns = width / density >= 300 ? 2 : 1;
          extent[1] = ((count + columns - 1) / columns) * line + 16 * density; return;
        }
        for (int i = 0; i < length; ) {
          int n = Character.isHighSurrogate(chars[i]) && i + 1 < length ? 2 : 1;
          float advance = masked ? 10 * density : paint.measureText(chars, i, n);
          if (extent[0] + advance > width - 12 * density) { extent[0] = 12 * density; extent[1] += line; }
          extent[0] += advance; i += n;
        }
      });
      setMeasuredDimension(width, Math.max((int) (60 * density), (int) extent[1]));
    }
    @Override public boolean onCheckIsTextEditor() { return false; }
  }
}
