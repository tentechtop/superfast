package com.superfast.walletobservation;

import android.app.Activity;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.TextView;
import com.facebook.react.bridge.UiThreadUtil;
import com.facebook.react.uimanager.SimpleViewManager;
import com.facebook.react.uimanager.ThemedReactContext;
import com.superfast.walletcustody.CustodyObservationPanel;

/** Fabric legacy-view interop wrapper. No JS properties, commands, or events. */
public final class CustodyObservationViewManager
    extends SimpleViewManager<CustodyObservationViewManager.ObservationView> {
  @Override
  public String getName() {
    return "SuperfastCustodyObservation";
  }

  @Override
  protected ObservationView createViewInstance(ThemedReactContext context) {
    UiThreadUtil.assertOnUiThread();
    return new ObservationView(context, context.getCurrentActivity());
  }

  @Override
  public void onDropViewInstance(ObservationView view) {
    UiThreadUtil.assertOnUiThread();
    try {
      view.close();
    } finally {
      super.onDropViewInstance(view);
    }
  }

  /** RN owns this box's size; all contained Android children are panel-owned. */
  static final class ObservationView extends FrameLayout {
    private CustodyObservationPanel panel;
    private boolean closed;
    private boolean layoutQueued;
    private final Runnable relayout = new Runnable() {
      @Override
      public void run() {
        try {
          if (closed || !isAttachedToWindow() || getWidth() <= 0 || getHeight() <= 0) return;
          // RN measures the outer view on size changes. Native details/text can
          // request their own layout between those changes without a JS timer.
          measure(View.MeasureSpec.makeMeasureSpec(getWidth(), View.MeasureSpec.EXACTLY),
              View.MeasureSpec.makeMeasureSpec(getHeight(), View.MeasureSpec.EXACTLY));
          layout(getLeft(), getTop(), getRight(), getBottom());
        } finally {
          layoutQueued = false;
        }
      }
    };

    ObservationView(ThemedReactContext context, Activity activity) {
      super(context);
      setSaveEnabled(false);
      setBackgroundColor(0xff080d0e);
      if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
        TextView unavailable = new TextView(context);
        unavailable.setText("无法确认应用环境");
        unavailable.setTextColor(0xffebf2e8);
        unavailable.setTextSize(16);
        unavailable.setGravity(Gravity.CENTER);
        unavailable.setSaveEnabled(false);
        addView(unavailable, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
        return;
      }
      // The existing observer validates the application UID and data context.
      // Neither a path nor an identity/capability can be supplied from JS.
      panel = new CustodyObservationPanel(activity);
      addView(panel, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
    }

    @Override
    public void requestLayout() {
      super.requestLayout();
      // super() can invoke this before this class's fields are initialized.
      if (relayout != null && !closed && !layoutQueued) {
        layoutQueued = true;
        if (!post(relayout)) layoutQueued = false;
      }
    }

    void close() {
      UiThreadUtil.assertOnUiThread();
      if (closed) return;
      closed = true;
      removeCallbacks(relayout);
      layoutQueued = false;
      CustodyObservationPanel previous = panel;
      panel = null;
      if (previous != null) previous.close();
      // Panel close terminates delivery and shuts down its queue. In-flight
      // local IO finishes on its existing worker; it is never claimed stopped.
    }

    @Override
    protected void onDetachedFromWindow() {
      try {
        close();
      } finally {
        super.onDetachedFromWindow();
      }
    }
  }
}
