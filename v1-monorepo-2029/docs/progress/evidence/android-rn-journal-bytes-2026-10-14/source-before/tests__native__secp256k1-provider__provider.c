#include "provider.h"

#include <stdlib.h>
#include <string.h>

#include <secp256k1.h>
#include <secp256k1_preallocated.h>
#include <secp256k1_recovery.h>

struct nsp_signer {
  secp256k1_context *context;
  void *context_memory;
  size_t context_size;
  uint8_t scalar[NSP_SCALAR_BYTES];
  uint8_t public_key[NSP_PUBLIC_BYTES];
};

/* Best effort controlled-memory clearing, not proof of runtime/provider or
 * physical erasure. The volatile stores are not replaced with ordinary memset.
 */
static void wipe(void *memory, size_t length) {
  volatile uint8_t *bytes = (volatile uint8_t *)memory;
  while (length != 0) {
    *bytes++ = 0;
    --length;
  }
}

/* Unexpected provider integrity/illegal-call failures are fatal, not returned
 * refusal codes. Suppress its message rather than exposing provider text. No
 * user callback, logger or recovery across potentially corrupted crypto state.
 */
static void provider_fatal(const char *message, void *data) {
  (void)message;
  (void)data;
  abort();
}

void nsp_signer_destroy(nsp_signer **slot) {
  nsp_signer *signer;
  if (slot == NULL || *slot == NULL) {
    return;
  }
  signer = *slot;
  *slot = NULL;
  if (signer->context != NULL) {
    secp256k1_context_preallocated_destroy(signer->context);
  }
  if (signer->context_memory != NULL) {
    /* Access only after provider destruction ends its exclusive ownership. */
    wipe(signer->context_memory, signer->context_size);
    free(signer->context_memory);
  }
  wipe(signer, sizeof(*signer));
  free(signer);
}

nsp_code nsp_signer_create(const uint8_t *scalar, size_t scalar_len,
                           const uint8_t *blind, size_t blind_len,
                           nsp_signer **out) {
  uint8_t owned_scalar[NSP_SCALAR_BYTES] = {0};
  uint8_t owned_blind[NSP_BLIND_BYTES] = {0};
  secp256k1_pubkey public_key;
  size_t public_length = NSP_PUBLIC_BYTES;
  nsp_signer *signer = NULL;
  nsp_code result = NSP_OK;

  if (out == NULL) {
    return NSP_NULL_ARGUMENT;
  }
  *out = NULL;
  if (scalar == NULL || blind == NULL) {
    return NSP_NULL_ARGUMENT;
  }
  if (scalar_len != NSP_SCALAR_BYTES || blind_len != NSP_BLIND_BYTES) {
    return NSP_LENGTH;
  }
  /* Exact input budgets precede copying, allocation and secret operations. */
  memcpy(owned_scalar, scalar, sizeof(owned_scalar));
  memcpy(owned_blind, blind, sizeof(owned_blind));
  memset(&public_key, 0, sizeof(public_key));
  if (secp256k1_ec_seckey_verify(secp256k1_context_static, owned_scalar) != 1) {
    result = NSP_KEY_RANGE;
    goto cleanup;
  }
  signer = (nsp_signer *)calloc(1, sizeof(*signer));
  if (signer == NULL) {
    result = NSP_ALLOCATION;
    goto cleanup;
  }
  memcpy(signer->scalar, owned_scalar, sizeof(signer->scalar));
  signer->context_size =
      secp256k1_context_preallocated_size(SECP256K1_CONTEXT_NONE);
  if (signer->context_size == 0) {
    result = NSP_CONTEXT;
    goto cleanup;
  }
  signer->context_memory = calloc(1, signer->context_size);
  if (signer->context_memory == NULL) {
    result = NSP_ALLOCATION;
    goto cleanup;
  }
  signer->context = secp256k1_context_preallocated_create(
      signer->context_memory, SECP256K1_CONTEXT_NONE);
  if (signer->context == NULL) {
    result = NSP_CONTEXT;
    goto cleanup;
  }
  secp256k1_context_set_illegal_callback(signer->context, provider_fatal, NULL);
  secp256k1_context_set_error_callback(signer->context, provider_fatal, NULL);
  if (secp256k1_context_randomize(signer->context, owned_blind) != 1) {
    result = NSP_CONTEXT;
    goto cleanup;
  }
  if (secp256k1_ec_pubkey_create(signer->context, &public_key,
                                 signer->scalar) != 1 ||
      secp256k1_ec_pubkey_serialize(signer->context, signer->public_key,
                                    &public_length, &public_key,
                                    SECP256K1_EC_UNCOMPRESSED) != 1 ||
      public_length != NSP_PUBLIC_BYTES || signer->public_key[0] != 4) {
    result = NSP_PROVIDER;
    goto cleanup;
  }
  *out = signer;
  signer = NULL;

cleanup:
  nsp_signer_destroy(&signer);
  wipe(owned_scalar, sizeof(owned_scalar));
  wipe(owned_blind, sizeof(owned_blind));
  wipe(&public_key, sizeof(public_key));
  return result;
}

nsp_code nsp_signer_public(const nsp_signer *signer, nsp_public_key *out) {
  if (out == NULL) {
    return NSP_NULL_ARGUMENT;
  }
  wipe(out, sizeof(*out));
  if (signer == NULL || signer->context == NULL) {
    return NSP_CONTEXT;
  }
  memcpy(out->bytes, signer->public_key, sizeof(out->bytes));
  return NSP_OK;
}

static int nonzero_scalar(const uint8_t *scalar) {
  uint8_t value = 0;
  size_t index;
  for (index = 0; index < NSP_SCALAR_BYTES; ++index) {
    value |= scalar[index];
  }
  return value != 0;
}

nsp_code nsp_signer_sign_digest(const nsp_signer *signer, const uint8_t *digest,
                                size_t digest_len, nsp_signature *out) {
  uint8_t owned_digest[NSP_DIGEST_BYTES] = {0};
  uint8_t compact[NSP_SIGNATURE_BYTES] = {0};
  secp256k1_ecdsa_recoverable_signature recoverable;
  secp256k1_ecdsa_signature normal;
  int recovery_id = -1;
  nsp_code result = NSP_OK;

  if (out == NULL) {
    return NSP_NULL_ARGUMENT;
  }
  wipe(out, sizeof(*out));
  if (digest == NULL) {
    return NSP_NULL_ARGUMENT;
  }
  if (digest_len != NSP_DIGEST_BYTES) {
    return NSP_LENGTH;
  }
  if (signer == NULL || signer->context == NULL) {
    return NSP_CONTEXT;
  }
  memcpy(owned_digest, digest, sizeof(owned_digest));
  memset(&recoverable, 0, sizeof(recoverable));
  memset(&normal, 0, sizeof(normal));
  /* NULL nonce/data selects the pinned default RFC6979, with no extra data. */
  if (secp256k1_ecdsa_sign_recoverable(signer->context, &recoverable,
                                       owned_digest, signer->scalar, NULL,
                                       NULL) != 1 ||
      secp256k1_ecdsa_recoverable_signature_serialize_compact(
          signer->context, compact, &recovery_id, &recoverable) != 1 ||
      secp256k1_ecdsa_recoverable_signature_convert(signer->context, &normal,
                                                    &recoverable) != 1) {
    result = NSP_PROVIDER;
    goto cleanup;
  }
  if (!nonzero_scalar(compact) || !nonzero_scalar(compact + NSP_SCALAR_BYTES)) {
    result = NSP_SIGNATURE;
    goto cleanup;
  }
  /* Inspect high-s without modifying it or its recovery bit. */
  if (secp256k1_ecdsa_signature_normalize(signer->context, NULL, &normal) !=
      0) {
    result = NSP_HIGH_S;
    goto cleanup;
  }
  if (recovery_id != 0 && recovery_id != 1) {
    result = NSP_RECOVERY_ID;
    goto cleanup;
  }
  compact[64] = (uint8_t)recovery_id;
  memcpy(out->bytes, compact, sizeof(out->bytes));

cleanup:
  wipe(owned_digest, sizeof(owned_digest));
  wipe(compact, sizeof(compact));
  wipe(&recoverable, sizeof(recoverable));
  wipe(&normal, sizeof(normal));
  return result;
}

const char *nsp_code_name(nsp_code code) {
  switch (code) {
  case NSP_OK:
    return "OK";
  case NSP_NULL_ARGUMENT:
    return "NULL_ARGUMENT";
  case NSP_LENGTH:
    return "LENGTH";
  case NSP_KEY_RANGE:
    return "KEY_RANGE";
  case NSP_ALLOCATION:
    return "ALLOCATION";
  case NSP_CONTEXT:
    return "CONTEXT";
  case NSP_PROVIDER:
    return "PROVIDER";
  case NSP_HIGH_S:
    return "HIGH_S";
  case NSP_RECOVERY_ID:
    return "RECOVERY_ID";
  case NSP_SIGNATURE:
    return "SIGNATURE";
  default:
    return "INTERNAL";
  }
}
