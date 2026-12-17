#include "vault.h"

#include <string.h>

static const uint8_t magic[8] = {'S', 'F', 'V', 'A', 'U', 'L', 'T', '1'};

vault_limits vault_default_limits(void) {
  vault_limits limits = {VAULT_MAX_BLOB_BYTES, VAULT_MAX_CIPHERTEXT_BYTES};
  return limits;
}

static int valid_limits(vault_limits limits) {
  return limits.max_blob_bytes > 0 &&
         limits.max_blob_bytes <= VAULT_MAX_BLOB_BYTES &&
         limits.max_ciphertext_bytes > 0 &&
         limits.max_ciphertext_bytes <= VAULT_MAX_CIPHERTEXT_BYTES;
}

static int nonzero(const uint8_t *bytes, size_t length) {
  size_t index;
  uint8_t combined = 0;
  for (index = 0; index < length; ++index)
    combined |= bytes[index];
  return combined != 0;
}

static uint16_t read_u16(const uint8_t *bytes) {
  return (uint16_t)((uint16_t)bytes[0] | ((uint16_t)bytes[1] << 8));
}

static uint32_t read_u32(const uint8_t *bytes) {
  return (uint32_t)bytes[0] | ((uint32_t)bytes[1] << 8) |
         ((uint32_t)bytes[2] << 16) | ((uint32_t)bytes[3] << 24);
}

static void write_u16(uint8_t *bytes, uint16_t value) {
  bytes[0] = (uint8_t)value;
  bytes[1] = (uint8_t)(value >> 8);
}

static void write_u32(uint8_t *bytes, uint32_t value) {
  size_t index;
  for (index = 0; index < 4; ++index)
    bytes[index] = (uint8_t)(value >> (index * 8));
}

static vault_code metadata_code(const vault_metadata *metadata) {
  if (metadata->container_version != 1)
    return VAULT_VERSION;
  if (metadata->local_aead_suite != 1)
    return VAULT_SUITE;
  if (!nonzero(metadata->wallet_id, sizeof(metadata->wallet_id)))
    return VAULT_WALLET_ID;
  if (!nonzero(metadata->profile_digest, sizeof(metadata->profile_digest)))
    return VAULT_PROFILE;
  if (metadata->account_index >= UINT32_C(0x80000000))
    return VAULT_INDEX;
  if (metadata->public_key[0] != 4)
    return VAULT_PUBLIC_PREFIX;
  return VAULT_OK;
}

vault_code vault_encode(const vault_metadata *metadata,
                        const uint8_t *ciphertext, size_t ciphertext_length,
                        vault_limits limits, vault_blob *out) {
  vault_code code;
  size_t total;
  if (out == NULL)
    return VAULT_NULL;
  memset(out, 0, sizeof(*out));
  if (metadata == NULL || ciphertext == NULL)
    return VAULT_NULL;
  if (!valid_limits(limits))
    return VAULT_LIMIT_CONFIG;
  code = metadata_code(metadata);
  if (code != VAULT_OK)
    return code;
  if (ciphertext_length < 17 || ciphertext_length > VAULT_MAX_CIPHERTEXT_BYTES)
    return VAULT_CIPHERTEXT_LENGTH;
  if (ciphertext_length > limits.max_ciphertext_bytes)
    return VAULT_LIMIT_CIPHERTEXT;
  total = VAULT_AAD_BYTES + ciphertext_length;
  if (total > limits.max_blob_bytes)
    return VAULT_LIMIT_OUTPUT;

  /* Complete metadata, length and budgets have passed; no later failure. */
  memcpy(out->bytes, magic, sizeof(magic));
  write_u16(out->bytes + 8, metadata->container_version);
  write_u16(out->bytes + 10, metadata->local_aead_suite);
  memcpy(out->bytes + 12, metadata->wallet_id, sizeof(metadata->wallet_id));
  memcpy(out->bytes + 28, metadata->profile_digest,
         sizeof(metadata->profile_digest));
  write_u32(out->bytes + 60, metadata->account_index);
  memcpy(out->bytes + 64, metadata->public_key, sizeof(metadata->public_key));
  memcpy(out->bytes + 129, metadata->address, sizeof(metadata->address));
  write_u32(out->bytes + 149, (uint32_t)ciphertext_length);
  memcpy(out->bytes + 153, metadata->nonce, sizeof(metadata->nonce));
  memcpy(out->bytes + VAULT_AAD_BYTES, ciphertext, ciphertext_length);
  out->length = total;
  return VAULT_OK;
}

vault_code vault_decode(const uint8_t *bytes, size_t length,
                        vault_limits limits, vault_record *out) {
  uint32_t ciphertext_length;
  size_t total;
  if (out == NULL)
    return VAULT_NULL;
  memset(out, 0, sizeof(*out));
  if (bytes == NULL)
    return VAULT_NULL;
  if (!valid_limits(limits))
    return VAULT_LIMIT_CONFIG;
  if (length > limits.max_blob_bytes)
    return VAULT_LIMIT_INPUT;
  if (length < VAULT_AAD_BYTES)
    return VAULT_TRUNCATED;
  if (memcmp(bytes, magic, sizeof(magic)) != 0)
    return VAULT_MAGIC;
  if (read_u16(bytes + 8) != 1)
    return VAULT_VERSION;
  if (read_u16(bytes + 10) != 1)
    return VAULT_SUITE;
  if (!nonzero(bytes + 12, 16))
    return VAULT_WALLET_ID;
  if (!nonzero(bytes + 28, 32))
    return VAULT_PROFILE;
  if (read_u32(bytes + 60) >= UINT32_C(0x80000000))
    return VAULT_INDEX;
  if (bytes[64] != 4)
    return VAULT_PUBLIC_PREFIX;
  ciphertext_length = read_u32(bytes + 149);
  if (ciphertext_length < 17 || ciphertext_length > VAULT_MAX_CIPHERTEXT_BYTES)
    return VAULT_CIPHERTEXT_LENGTH;
  if (ciphertext_length > limits.max_ciphertext_bytes)
    return VAULT_LIMIT_CIPHERTEXT;
  /* Declared u32 has now been bounded to 4112 before size arithmetic/copy. */
  total = VAULT_AAD_BYTES + (size_t)ciphertext_length;
  if (length < total)
    return VAULT_TRUNCATED;
  if (length > total)
    return VAULT_TRAILING;

  out->metadata.container_version = 1;
  out->metadata.local_aead_suite = 1;
  memcpy(out->metadata.wallet_id, bytes + 12, sizeof(out->metadata.wallet_id));
  memcpy(out->metadata.profile_digest, bytes + 28,
         sizeof(out->metadata.profile_digest));
  out->metadata.account_index = read_u32(bytes + 60);
  memcpy(out->metadata.public_key, bytes + 64,
         sizeof(out->metadata.public_key));
  memcpy(out->metadata.address, bytes + 129, sizeof(out->metadata.address));
  memcpy(out->metadata.nonce, bytes + 153, sizeof(out->metadata.nonce));
  memcpy(out->aad, bytes, sizeof(out->aad));
  memcpy(out->ciphertext, bytes + VAULT_AAD_BYTES, ciphertext_length);
  out->ciphertext_length = ciphertext_length;
  out->format_parsed = 1;
  memcpy(out->meaning, "unverified_ciphertext",
         sizeof("unverified_ciphertext"));
  return VAULT_OK;
}

const char *vault_code_name(vault_code code) {
  switch (code) {
  case VAULT_OK:
    return "OK";
  case VAULT_NULL:
    return "NULL";
  case VAULT_LIMIT_CONFIG:
    return "LIMIT_CONFIG";
  case VAULT_LIMIT_INPUT:
    return "LIMIT_INPUT";
  case VAULT_TRUNCATED:
    return "TRUNCATED";
  case VAULT_MAGIC:
    return "MAGIC";
  case VAULT_VERSION:
    return "VERSION";
  case VAULT_SUITE:
    return "SUITE";
  case VAULT_WALLET_ID:
    return "WALLET_ID";
  case VAULT_PROFILE:
    return "PROFILE";
  case VAULT_INDEX:
    return "INDEX";
  case VAULT_PUBLIC_PREFIX:
    return "PUBLIC_PREFIX";
  case VAULT_CIPHERTEXT_LENGTH:
    return "CIPHERTEXT_LENGTH";
  case VAULT_LIMIT_CIPHERTEXT:
    return "LIMIT_CIPHERTEXT";
  case VAULT_TRAILING:
    return "TRAILING";
  case VAULT_LIMIT_OUTPUT:
    return "LIMIT_OUTPUT";
  default:
    return "INTERNAL";
  }
}
