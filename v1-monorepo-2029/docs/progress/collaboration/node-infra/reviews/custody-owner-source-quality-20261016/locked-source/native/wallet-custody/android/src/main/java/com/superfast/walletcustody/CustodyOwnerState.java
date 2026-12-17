package com.superfast.walletcustody;

/** One native page instance, one non-reused native epoch, one purpose. No resume. */
final class CustodyOwnerState {
  enum Phase { INPUT, PREPARING, PREVIEW, BACKUP, CHALLENGE, REVIEW, PROVIDER, AUTH, WRITING, TERMINAL }
  final long epoch;
  final boolean importing;
  private Phase phase;
  CustodyOwnerState(long epoch, boolean importing) {
    if (epoch <= 0) throw new IllegalArgumentException("HANDLE");
    this.epoch = epoch; this.importing = importing;
    phase = importing ? Phase.INPUT : Phase.PREPARING;
  }
  synchronized Phase phase() { return phase; }
  synchronized boolean move(long captured, Phase from, Phase to) {
    if (captured != epoch || phase != from || phase == Phase.TERMINAL) return false;
    phase = to; return true;
  }
  synchronized boolean accepts(long captured, Phase expected) { return captured == epoch && phase == expected; }
  synchronized boolean active() { return phase != Phase.TERMINAL; }
  synchronized void revoke() { phase = Phase.TERMINAL; }
}
