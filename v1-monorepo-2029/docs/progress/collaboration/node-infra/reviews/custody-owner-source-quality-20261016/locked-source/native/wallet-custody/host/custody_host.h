#ifndef SUPERFAST_CUSTODY_HOST_H
#define SUPERFAST_CUSTODY_HOST_H
#include "recovery_full.h"
#include "vault_store.h"

typedef enum {
  NH_OK = 0, NH_INPUT, NH_MEMORY, NH_HANDLES, NH_HANDLE, NH_BUSY,
  NH_CANCELLED, NH_EXPIRED, NH_CLOCK, NH_RANDOM, NH_AUTH,
  NH_CONTAINER, NH_PAYLOAD, NH_DERIVE, NH_IDENTITY,
  NH_USED, NH_CONFLICT, NH_WRITE_UNKNOWN, NH_STORAGE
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

typedef struct {
  uint64_t id;
  uint8_t wallet_id[16];
  nr_identity identity;
  size_t payload_length;
} nh_draft_info; /* Public preview only; never a secret or backup confirmation. */
typedef enum {
  NP_NONE=0, NP_DURABLE=1, NP_CONFLICT=2,
  NP_WRITE_UNKNOWN=3, NP_DURABLE_REVOKED=4
} np_outcome;
typedef struct {
  np_outcome outcome;
  uint8_t wallet_id[16];
  nr_identity identity; /* Only populated for NH_OK + NP_DURABLE. */
} np_result;

/* Native asynchronous creation precursor, same fixed 256-bit/index0/empty
 * passphrase scope as nh_generate_cipher. A process-owned monotonic reaper
 * destroys idle expired secret drafts even if no callback/method arrives.
 * Active workers own cleanup; cancellation/expiry only revoke them.
 * No plaintext accessor. Bind once to the trusted system provider's nonce.
 * Publish consumes the attempt and accepts no caller plaintext/ciphertext.
 * The dedicated directory FD is established by the trusted native Context
 * adapter. Only existing vs_create performs publication, never overwrite/retry.
 * Unknown or durable-after-revocation outcomes are not wallet creation success. */
nh_code nh_draft_prepare(nh_draft_info *out);
/* Android owner registers a secret-free nh_begin ID before starting the worker,
 * so owner close can revoke generation too. This does not reset its deadline. */
nh_code nh_draft_prepare_existing(uint64_t id,nh_draft_info *out);
nh_code nh_draft_bind(uint64_t id,const uint8_t *provider_nonce,size_t length,
                      uint8_t aad[VAULT_AAD_BYTES]);
nh_code nh_draft_publish(uint64_t id,int directory_fd,nh_seal seal,void *context,np_result *out);
/* Protected native owner flow only; opaque IDs never leave that owner for JS.
 * The process-monotonic ID is also its non-reusable epoch. Purpose 1=create,
 * 2=import. No deadline reset at prepare/review/backup/authentication stages. */
nh_code nh_owner_begin(unsigned purpose,uint64_t *id);
nh_code nh_owner_generate(uint64_t id,nh_draft_info *out);
nh_code nh_owner_import(uint64_t id,const uint8_t*,size_t,const uint8_t*,size_t,
  uint32_t exact_index,nh_draft_info *out);
nh_code nh_owner_show_backup(uint64_t id,nrf_mnemonic_consumer,void*);
nh_code nh_owner_hide_backup(uint64_t id,unsigned positions[3]);
nh_code nh_owner_verify_backup(uint64_t id,const uint8_t *three_words,size_t length);
/* Only a trusted native review button may arm local publication. Create needs
 * this owner's successful three-word challenge first; no bool grants backup.
 * Import needs exact recovered identity displayed by its protected owner.
 * No signing/chain-activation capability is conferred. */
nh_code nh_owner_arm(uint64_t id);
nh_code nh_owner_check(uint64_t id);
nh_code nh_owner_public_plan(uint64_t id,nh_draft_info *out);
#endif
