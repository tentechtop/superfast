package com.superfast.walletcustody;

import android.app.Activity;
import android.app.Application;
import android.content.Context;
import android.content.ContextWrapper;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.IOException;
import java.lang.ref.WeakReference;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.Set;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Reusable, unregistered read-only view. No Activity/Intent/RN/product entry. */
public final class CustodyObservationPanel extends LinearLayout implements AutoCloseable {
  private static final int BG = 0xff080d0e, FG = 0xffebf2e8, GREEN = 0xffbbff28;
  private final CustodyObservationRequest requests = new CustodyObservationRequest();
  private final Handler main = new Handler(Looper.getMainLooper());
  private final ThreadPoolExecutor worker = new ThreadPoolExecutor(1, 1, 0, TimeUnit.MILLISECONDS,
      new LinkedBlockingQueue<Runnable>());
  private final Activity host;
  private final TextView headline, note, age, details;
  private final Button refresh, expand;
  private boolean attached, paused, expanded;
  private final Lifecycle lifecycle = new Lifecycle(this);
  private final CustodyObservationRequest.Delivery delivery = new CustodyObservationRequest.Delivery(
      requests, new StopWorker(worker), lifecycle::release);
  private final Runnable uiClose = new CloseUi(this);

  private static final class StopWorker implements Runnable {
    private final ThreadPoolExecutor executor;
    StopWorker(ThreadPoolExecutor executor) { this.executor = executor; }
    @Override public void run() {
      try { executor.shutdown(); } finally { executor.getQueue().clear(); }
    }
  }
  private static final class CloseUi implements Runnable {
    private final WeakReference<CustodyObservationPanel> target;
    CloseUi(CustodyObservationPanel panel) { target = new WeakReference<>(panel); }
    @Override public void run() {
      CustodyObservationPanel panel = target.get();
      if (panel != null) panel.close();
    }
  }
  private static final class ObservedUi implements Runnable {
    private final WeakReference<CustodyObservationPanel> target;
    private final CustodyObservationRequest.Delivery delivery;
    private final CustodyObservationSummary summary;
    private final long ticket;
    ObservedUi(CustodyObservationPanel panel, long ticket, CustodyObservationSummary summary) {
      target = new WeakReference<>(panel); delivery = panel.delivery;
      this.ticket = ticket; this.summary = summary;
    }
    @Override public void run() {
      CustodyObservationPanel panel = target.get();
      if (panel == null) delivery.fail();
      else panel.deliver(ticket, summary);
    }
  }

  /** Application registration holds no strong Panel/Activity reference. */
  private static final class Lifecycle implements Application.ActivityLifecycleCallbacks {
    private final WeakReference<CustodyObservationPanel> target;
    private Application application;
    Lifecycle(CustodyObservationPanel panel) { target = new WeakReference<>(panel); }
    synchronized void attach(Application app) {
      if (application != null || target.get() == null) return;
      application = app; // release still attempts unregister after partial registration failure.
      app.registerActivityLifecycleCallbacks(this);
    }
    void release() {
      target.clear(); // Break retention before any framework cleanup that might fail.
      Application app;
      synchronized (this) { app = application; application = null; }
      if (app != null) app.unregisterActivityLifecycleCallbacks(this);
    }
    private void changed(Activity activity, boolean paused, boolean destroyed) {
      CustodyObservationPanel panel = target.get();
      if (panel == null || panel.host != activity || panel.requests.isClosed()) return;
      if (destroyed) panel.close();
      else { panel.paused = paused; panel.visibilityChanged(); }
    }
    @Override public void onActivityPaused(Activity a) { changed(a, true, false); }
    @Override public void onActivityStopped(Activity a) { changed(a, true, false); }
    @Override public void onActivityResumed(Activity a) { changed(a, false, false); }
    @Override public void onActivityDestroyed(Activity a) { changed(a, true, true); }
    @Override public void onActivityCreated(Activity a, Bundle b) {}
    @Override public void onActivityStarted(Activity a) {}
    @Override public void onActivitySaveInstanceState(Activity a, Bundle b) {}
  }

  public CustodyObservationPanel(Context context) {
    super(context);
    requireMain(); host = activity(context);
    setOrientation(VERTICAL); setBackgroundColor(BG); setPadding(dp(20), dp(20), dp(20), dp(20));
    setSaveEnabled(false);
    label("本地钱包状态", 14, 0xff97a59e);
    headline = label("尚未读取", 23, FG);
    headline.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
    note = label("", 14, GREEN); age = label("", 12, 0xff97a59e);
    LinearLayout actions = new LinearLayout(context);
    addView(actions, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));
    refresh = button("刷新"); expand = button("详情");
    actions.addView(refresh, new LayoutParams(0, dp(48), 1));
    LayoutParams second = new LayoutParams(0, dp(48), 1); second.setMarginStart(dp(12));
    actions.addView(expand, second);
    refresh.setOnClickListener(v -> refresh());
    expand.setOnClickListener(v -> { expanded = !expanded; render(); });
    ScrollView scroll = new ScrollView(context); scroll.setFillViewport(false); scroll.setSaveEnabled(false);
    details = new TextView(context); details.setTextColor(0xffb7c3bc); details.setTextSize(14);
    details.setPadding(0, dp(16), 0, dp(12)); details.setSaveEnabled(false); details.setLineSpacing(dp(5), 1);
    scroll.addView(details); addView(scroll, new LayoutParams(LayoutParams.MATCH_PARENT, 0, 1));
    render();
  }

  /** Manual only: duplicate/busy/inactive requests never queue more reads. */
  public void refresh() {
    requireMain();
    long ticket = requests.begin();
    if (ticket == 0) return;
    boolean submitted = false;
    try {
      render();
      // Context validation, alias metadata, disk and JNI all remain in the observer.
      // Constructing it canonicalizes its data path, so that also runs off UI.
      worker.execute(() -> {
        boolean finished = false;
        try {
          delivery.guard(() -> {
            CustodyObservationSummary result;
            try { result = CustodyObservationSummary.from(new CustodyObservation(getContext()).observe()); }
            catch (IOException e) {
              result = CustodyObservationSummary.failure("OBSERVATION".equals(e.getMessage())
                  ? CustodyObservationSummary.Failure.FORMAT : "CONTEXT".equals(e.getMessage())
                  ? CustodyObservationSummary.Failure.CONTEXT : CustodyObservationSummary.Failure.READ);
            } catch (SecurityException e) { result = CustodyObservationSummary.failure(CustodyObservationSummary.Failure.ACCESS); }
            catch (LinkageError e) { result = CustodyObservationSummary.failure(CustodyObservationSummary.Failure.COMPONENT); }
            catch (OutOfMemoryError e) { result = CustodyObservationSummary.failure(CustodyObservationSummary.Failure.RESOURCE); }
            catch (RuntimeException e) { result = CustodyObservationSummary.failure(CustodyObservationSummary.Failure.READ); }
            return main.post(new ObservedUi(this, ticket, result));
          });
          finished = true;
        } finally {
          // Also covers allocation of the guard argument itself, before guard().
          if (!finished) delivery.fail();
          if (requests.hasFailed()) closeUiWhenAvailable();
        }
      });
      submitted = true;
    } finally {
      if (!submitted) { delivery.fail(); closeUiWhenAvailable(); }
    }
  }

  private void deliver(long ticket, CustodyObservationSummary result) {
    requireMain();
    boolean finished = false;
    try {
      requests.complete(ticket, result);
      if (!requests.isClosed()) render();
      finished = true;
    } finally { if (!finished) { delivery.fail(); closeUiWhenAvailable(); } }
  }
  private void closeUiWhenAvailable() {
    // Non-UI ownership has already terminated; this best effort is never its gate.
    try {
      if (Looper.myLooper() == Looper.getMainLooper()) close();
      else main.post(uiClose);
    } catch (RuntimeException | Error unavailable) { /* no View access from worker */ }
  }
  private void visibilityChanged() {
    if (refresh == null) return; // Android may invoke visibility callbacks in super().
    boolean visible = attached && host != null && !host.isFinishing() && !host.isDestroyed()
        && !paused && getWindowVisibility() == VISIBLE && isShown() && hasWindowFocus();
    requests.setActive(visible); render(); // Never refresh automatically on return.
  }
  @Override protected void onAttachedToWindow() {
    super.onAttachedToWindow(); attached = true;
    boolean finished = false;
    try {
      if (host != null && !requests.isClosed()) lifecycle.attach(host.getApplication());
      visibilityChanged(); finished = true;
    } finally { if (!finished) { delivery.fail(); closeUiWhenAvailable(); } }
  }
  @Override protected void onDetachedFromWindow() {
    close(); attached = false; super.onDetachedFromWindow();
  }
  @Override public void onWindowFocusChanged(boolean focused) { super.onWindowFocusChanged(focused); visibilityChanged(); }
  @Override protected void onWindowVisibilityChanged(int value) { super.onWindowVisibilityChanged(value); visibilityChanged(); }
  @Override public void onVisibilityAggregated(boolean visible) { super.onVisibilityAggregated(visible); visibilityChanged(); }
  @Override public void close() {
    requireMain(); delivery.close(); // No interrupt/false cancellation of in-flight local IO.
    render();
  }

  private void render() {
    CustodyObservationRequest.State state = requests.state();
    CustodyObservationSummary summary = state.summary;
    headline.setText(summary == null ? host == null ? "无法确认应用环境" : "尚未读取" : summary.headline);
    String hint = summary == null ? "" : summary.note;
    note.setText(hint); note.setVisibility(hint.isEmpty() ? GONE : VISIBLE);
    age.setText(state.closed ? state.failed ? summary == null ? "读取未完成" : "上次观察 · 读取未完成"
        : summary == null ? "已关闭" : "上次观察 · 已关闭"
        : state.stale ? state.busy ? "上次观察 · 读取仍在结束" : "上次观察 · 请刷新"
        : state.busy ? "正在读取" : "");
    age.setVisibility(age.getText().length() == 0 ? GONE : VISIBLE);
    refresh.setText(state.busy ? "读取中" : "刷新");
    refresh.setEnabled(state.active && !state.busy && !state.closed);
    refresh.setAlpha(refresh.isEnabled() ? 1f : .45f);
    expand.setEnabled(summary != null && !state.closed); expand.setText(expanded ? "收起" : "详情");
    details.setVisibility(expanded && summary != null ? VISIBLE : GONE);
    details.setText(summary == null ? "" : String.join("\n", summary.details));
  }
  private TextView label(String text, int size, int color) {
    TextView view = new TextView(getContext()); view.setText(text); view.setTextSize(size); view.setTextColor(color);
    view.setPadding(0, 0, 0, dp(12)); view.setSaveEnabled(false);
    addView(view, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)); return view;
  }
  private Button button(String text) {
    Button view = new Button(getContext()); view.setText(text); view.setTextColor(GREEN); view.setTextSize(15); view.setAllCaps(false);
    GradientDrawable surface = new GradientDrawable(); surface.setColor(0xff121c17); surface.setCornerRadius(dp(14)); surface.setStroke(dp(1), 0xff435333);
    view.setBackground(surface); view.setSaveEnabled(false); return view;
  }
  private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
  private static void requireMain() { if (Looper.myLooper() != Looper.getMainLooper()) throw new IllegalStateException("UI_THREAD"); }
  private static Activity activity(Context context) {
    Set<Context> seen = Collections.newSetFromMap(new IdentityHashMap<Context, Boolean>());
    while (context != null && seen.add(context)) {
      if (context instanceof Activity) return (Activity) context;
      if (!(context instanceof ContextWrapper)) break;
      context = ((ContextWrapper) context).getBaseContext();
    }
    return null;
  }
}
