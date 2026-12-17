#ifndef SUPERFAST_CUSTODY_HOST_H
#define SUPERFAST_CUSTODY_HOST_H
#include "recovery_full.h"
#include "vault_store.h"

typedef enum {
  NH_OK = 0, NH_INPUT, NH_MEMORY, NH_HANDLES, NH_HANDLE, NH_BUSY,
  NH_CANCELLED, NH_EXPIRED, NH_CLOCK, NH_RANDOM, NH_AUTH,
  NH_CONTAINER, NH_PAYLOAD, NH_DERIVE, NH_IDENTITY
} nh_code;

/* Native-only provider boundary. Fixed trusted adapters perform real AEAD, not
 * caller/JS authentication assertions. Each callback is synchronous; it owns
 * and clears any additional private copies. No callback or secret buffer is
 * exposed through RN. These function pointers are not a same-process sandbox.
 * Unseal must authenticate the supplied exact AAD/ciphertext before releasing
 * plaintext. Seal must use provider-generated nonce and authenticate all AAD. */
typedef int (*nh_unseal)(void *context, const vault_record *record,
                        uint8_t *plaintext, size_t capacity, size_t *length);
typedef int (*nh_seal)(void *context, const vault_metadata *identity,
                      const uint8_t *plaintext, size_t length, vault_blob *out);

/* Begin holds no secrets. Opaque monotonically allocated native IDs are never
 * reused; fixed 120s native CLOCK_MONOTONIC deadline. One operation consumes an
 * ID on success or failure. Cancel destroys idle IDs or atomically revokes an
 * in-flight worker, which owns cleanup until it returns. No raw pointer handles.
 * Native callers must also cancel on owner lifecycle changes. */
nh_code nh_begin(uint64_t *id);
nh_code nh_cancel(uint64_t id);

/* Internal creation prerequisite only: 256-bit entropy, wallet ID and fresh
 * blinding are obtained here from getrandom(GRND_NONBLOCK), never supplied by
 * JS/model. Fixed profile/index 0/no optional passphrase for this first stage.
 * No native input UI, Keystore creation, file write, backup or signing bridge. */
nh_code nh_generate_cipher(uint64_t id, nh_seal seal, void *context,
                           vault_blob *out, nr_identity *public_identity);
/* Caller keeps inputs stable for copying; all work uses owned copies. Only
 * after AEAD success, fixed profile decode, derivation and full identity match
 * can public_identity be published. Every failure clears the entire output.
 * A public identity is not a wallet capability or funds authorization. */
nh_code nh_verify_cipher(uint64_t id, const uint8_t wallet_id[16],
                         const uint8_t *blob, size_t length,
                         nh_unseal unseal, void *context, nr_identity *public_identity);
const char *nh_code_name(nh_code code);
#endif
