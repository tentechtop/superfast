#ifndef SUPERFAST_VAULT_ENVELOPE_CANDIDATE_H
#define SUPERFAST_VAULT_ENVELOPE_CANDIDATE_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

enum {
  VAULT_AAD_BYTES = 165,
  VAULT_MAX_CIPHERTEXT_BYTES = 4112,
  VAULT_MAX_BLOB_BYTES = 4277,
  VAULT_MEANING_BYTES = 22
};

typedef struct {
  size_t max_blob_bytes;
  size_t max_ciphertext_bytes;
} vault_limits;

typedef struct {
  uint16_t container_version;
  uint16_t local_aead_suite;
  uint8_t wallet_id[16];
  uint8_t profile_digest[32];
  uint32_t account_index;
  uint8_t public_key[65];
  uint8_t address[20];
  uint8_t nonce[12];
} vault_metadata;

typedef struct {
  uint8_t bytes[VAULT_MAX_BLOB_BYTES];
  size_t length;
} vault_blob;

typedef struct {
  vault_metadata metadata;
  uint8_t aad[VAULT_AAD_BYTES];
  uint8_t ciphertext[VAULT_MAX_CIPHERTEXT_BYTES];
  size_t ciphertext_length;
  int format_parsed;
  int authenticated;
  int secrets_available;
  int funds_authorized;
  char meaning[VAULT_MEANING_BYTES];
} vault_record;

typedef enum {
  VAULT_OK = 0,
  VAULT_NULL,
  VAULT_LIMIT_CONFIG,
  VAULT_LIMIT_INPUT,
  VAULT_TRUNCATED,
  VAULT_MAGIC,
  VAULT_VERSION,
  VAULT_SUITE,
  VAULT_WALLET_ID,
  VAULT_PROFILE,
  VAULT_INDEX,
  VAULT_PUBLIC_PREFIX,
  VAULT_CIPHERTEXT_LENGTH,
  VAULT_LIMIT_CIPHERTEXT,
  VAULT_TRAILING,
  VAULT_LIMIT_OUTPUT
} vault_code;

/* Public local container syntax only: no AEAD, secrets, key storage, randomness
 * or permission API. Callers provide actual valid buffers and disjoint outputs,
 * and do not mutate inputs during calls. Invalid native addresses and data
 * races are outside the C memory contract. Every returned failure clears the
 * entire provided fixed output. Successful records describe unverified
 * ciphertext.
 */
vault_limits vault_default_limits(void);
vault_code vault_encode(const vault_metadata *metadata,
                        const uint8_t *ciphertext, size_t ciphertext_length,
                        vault_limits limits, vault_blob *out);
vault_code vault_decode(const uint8_t *bytes, size_t length,
                        vault_limits limits, vault_record *out);
const char *vault_code_name(vault_code code);

#ifdef __cplusplus
}
#endif
#endif
