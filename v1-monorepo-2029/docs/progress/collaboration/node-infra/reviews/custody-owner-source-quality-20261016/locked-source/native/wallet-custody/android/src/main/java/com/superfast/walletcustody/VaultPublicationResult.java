package com.superfast.walletcustody;

/** Preallocated before disk IO; reports local publication only, never backup/funds approval. */
final class VaultPublicationResult {
  static final int NONE = 0, DURABLE = 1, CONFLICT = 2, UNKNOWN = 3, DURABLE_REVOKED = 4;
  static final int CANCELLED = 6, WRITE_UNKNOWN = 17, STORAGE = 18;
  private static final String[] CODES = {
    "OK", "INPUT", "MEMORY", "HANDLES", "HANDLE", "BUSY", "CANCELLED", "EXPIRED", "CLOCK", "RANDOM",
    "AUTH", "CONTAINER", "PAYLOAD", "DERIVE", "IDENTITY", "USED", "CONFLICT", "WRITE_UNKNOWN", "STORAGE"
  };
  // Native nh_code has 0..18; keep mapping below explicit and checked by JNI static assertions.
  private final byte[] walletId, identity;
  private int status;
  private boolean finished;

  VaultPublicationResult(byte[] walletId, byte[] identity) {
    if (walletId == null || walletId.length != 16 || identity == null || identity.length != 121)
      throw new IllegalArgumentException("INPUT");
    this.walletId = walletId.clone(); this.identity = identity.clone();
  }
  static int packed(int outcome, int code) { return (outcome << 8) | code; }
  static String codeName(int code) { return code >= 0 && code < CODES.length ? CODES[code] : "STORAGE"; }
  static int ownerRevoked(int status) {
    int outcome = status >>> 8;
    if (outcome == DURABLE) return packed(DURABLE_REVOKED, CANCELLED);
    if (outcome == NONE) return packed(NONE, CANCELLED);
    return status; // Do not erase conflict/unknown/durable-after-revocation facts.
  }
  synchronized void finish(int nativeStatus) {
    if (finished) throw new IllegalStateException("USED");
    int code = nativeStatus & 255, outcome = nativeStatus >>> 8;
    if (code >= CODES.length || outcome > DURABLE_REVOKED ||
        (code == 0) != (outcome == DURABLE)) nativeStatus = packed(UNKNOWN, STORAGE);
    status = nativeStatus; finished = true;
  }
  /** Native owner may be revoked after the worker returns but before its UI
   * delivery. Preserve observed disk facts, suppress identity without allocation. */
  synchronized void revokeOwner() { ready(); status = ownerRevoked(status); }
  private void ready() { if (!finished) throw new IllegalStateException("PENDING"); }
  synchronized int outcome() { ready(); return status >>> 8; }
  synchronized String errorCode() { ready(); return (status & 255) == 0 ? null : CODES[status & 255]; }
  synchronized boolean durableObserved() { ready(); return outcome() == DURABLE || outcome() == DURABLE_REVOKED; }
  synchronized boolean requiresObservation() { ready(); return outcome() == UNKNOWN || outcome() == DURABLE_REVOKED; }
  synchronized byte[] walletId() { ready(); return walletId.clone(); }
  synchronized byte[] publishedIdentity() { ready(); return outcome() == DURABLE && (status & 255) == 0 ? identity.clone() : null; }
}
