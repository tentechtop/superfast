#ifndef SUPERFAST_RECOVERY_PAYLOAD_H
#define SUPERFAST_RECOVERY_PAYLOAD_H
#include "vault.h"

enum { VR_MAX_PASSPHRASE = 1024, VR_MAX_PAYLOAD = 1105 };
typedef struct {
  uint32_t account_index;
  uint8_t entropy[32];
  size_t entropy_length;
  uint8_t passphrase[VR_MAX_PASSPHRASE];
  size_t passphrase_length;
} vr_material;
typedef struct { uint8_t bytes[VR_MAX_PAYLOAD]; size_t length; } vr_payload;
typedef enum {
  VR_OK = 0, VR_NULL, VR_LENGTH, VR_MAGIC, VR_VERSION, VR_PROFILE,
  VR_INDEX, VR_ENTROPY, VR_PASSPHRASE, VR_TRUNCATED, VR_TRAILING
} vr_code;

/* Internal secret buffers only, no JS/Agent/permission API. Callers supply live,
 * stable, disjoint storage. Metadata is untrusted; matching is not authentication.
 * Caller must authenticate the container and verify derived identity separately.
 * Passphrase bytes are preserved exactly, without trimming or normalization;
 * derivation must perform the profile's pure NFKD before BIP39 PBKDF2. */
void vr_profile_digest(uint8_t out[32]);
void vr_clear(void *memory, size_t length);
vr_code vr_encode(const vr_material *material, const vault_metadata *metadata, vr_payload *out);
vr_code vr_decode(const uint8_t *bytes, size_t length, const vault_metadata *metadata, vr_material *out);
const char *vr_code_name(vr_code code);
#endif
