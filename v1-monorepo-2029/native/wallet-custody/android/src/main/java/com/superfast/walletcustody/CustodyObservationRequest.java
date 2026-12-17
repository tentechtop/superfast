package com.superfast.walletcustody;

/** One read at a time. Epoch invalidation discards delivery, never interrupts IO. */
final class CustodyObservationRequest {
  static final class State {
    final boolean active, busy, closed, stale, failed;
    final CustodyObservationSummary summary;
    State(boolean active, boolean busy, boolean closed, boolean stale, boolean failed,
        CustodyObservationSummary summary) {
      this.active = active; this.busy = busy; this.closed = closed;
      this.stale = stale; this.summary = summary;
      this.failed = failed;
    }
  }
  private long epoch, running;
  private boolean active, closed, stale, failed;
  private CustodyObservationSummary summary;

  synchronized void setActive(boolean value) {
    if (closed || active == value) return;
    advance();
    if (!closed) active = value;
    if (!value && summary != null) stale = true;
  }

  synchronized long begin() {
    if (closed || !active || running != 0) return 0;
    advance();
    if (closed) return 0;
    running = epoch;
    return running;
  }

  synchronized boolean complete(long ticket, CustodyObservationSummary value) {
    if (ticket == 0 || ticket != running) return false;
    running = 0; // A discarded read still drains the single worker reservation.
    if (closed || !active || ticket != epoch) return false;
    summary = value == null ? CustodyObservationSummary.failure(
        CustodyObservationSummary.Failure.FORMAT) : value;
    stale = false;
    return true;
  }

  synchronized void close() {
    if (closed) return;
    advance(); closed = true; active = false;
    if (summary != null) stale = true;
    // running remains reserved until its callback drains; no claim/pointer exists.
  }

  /** Discards delivery reservations only; does not assert that begun IO stopped. */
  synchronized void abandon() {
    close(); running = 0; failed = true;
  }
  synchronized void drainClosed() { if (closed) running = 0; }
  synchronized boolean isClosed() { return closed; }
  synchronized boolean hasFailed() { return failed; }
  synchronized State state() { return new State(active, running != 0, closed, stale, failed, summary); }

  /** Preallocated non-UI ownership guard. No Android, View or native pointers. */
  static final class Delivery {
    private final CustodyObservationRequest requests;
    private final Runnable stopWorker, releaseLifecycle;
    private boolean disposed;
    private volatile boolean cleanupFailed;
    Delivery(CustodyObservationRequest requests, Runnable stopWorker, Runnable releaseLifecycle) {
      this.requests = requests; this.stopWorker = stopWorker; this.releaseLifecycle = releaseLifecycle;
    }
    void guard(java.util.function.BooleanSupplier attempt) {
      if (requests.isClosed()) { requests.drainClosed(); return; }
      boolean delivered = false;
      try { delivered = attempt.getAsBoolean(); }
      finally { if (!delivered) fail(); }
    }
    void fail() { requests.abandon(); dispose(); }
    void close() { requests.close(); requests.drainClosed(); dispose(); }
    boolean cleanupFailed() { return cleanupFailed; }
    private void dispose() {
      synchronized (this) { if (disposed) return; disposed = true; }
      // Each disposer is attempted even if the other throws. Terminal state is
      // already published. Cleanup failure is retained, never called a success.
      try { stopWorker.run(); }
      catch (RuntimeException | Error failure) { cleanupFailed = true; }
      finally {
        try { releaseLifecycle.run(); }
        catch (RuntimeException | Error failure) { cleanupFailed = true; }
      }
    }
  }
  private void advance() {
    if (epoch == Long.MAX_VALUE) { closed = true; active = false; stale = summary != null; }
    else ++epoch;
  }
}
