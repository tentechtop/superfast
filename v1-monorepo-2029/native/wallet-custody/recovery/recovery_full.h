#ifndef SUPERFAST_RECOVERY_FULL_H
#define SUPERFAST_RECOVERY_FULL_H
#include "recovery_provider.h"
#include "recovery_payload.h"

typedef enum {
  NRF_OK=0, NRF_NULL, NRF_LIMIT_CONFIG, NRF_LIMIT_INPUT, NRF_TEXT_ENCODING,
  NRF_LIMIT_NORMALIZED, NRF_MNEMONIC_FORMAT, NRF_MNEMONIC_COUNT,
  NRF_MNEMONIC_WORD, NRF_MNEMONIC_CHECKSUM, NRF_INDEX, NRF_ENTROPY,
  NRF_CANCELLED, NRF_EXPIRED, NRF_CLOCK, NRF_KDF, NRF_PROVIDER, NRF_PAYLOAD
} nrf_code;
typedef struct { size_t mnemonic_bytes, passphrase_bytes; } nrf_limits;

/* Internal native secret buffers only. No JS strings, wallet permission,
 * randomness, AEAD authentication, persistence or signer interface. Imported
 * material contains entropy and exact original UTF-8 passphrase; its trusted
 * caller owns and must clear it. Live stable disjoint buffers are required.
 * Limits are 1..1024 before AND after pure NFKD Unicode 15.0 normalization.
 * Clock/deadline and fresh blind follow nr_derive_public's native contract.
 * All failed fixed outputs are cleared in full. */
nrf_code nrf_import_material(const uint8_t *mnemonic, size_t mnemonic_length,
  const uint8_t *passphrase, size_t passphrase_length, uint32_t exact_index,
  nrf_limits limits, const atomic_bool *cancelled, uint64_t deadline,
  vr_material *out);
nrf_code nrf_derive_material(const vr_material *material, nrf_limits limits,
  const uint8_t *blind, size_t blind_length, const atomic_bool *cancelled,
  uint64_t deadline, nr_identity *out);
nrf_code nrf_derive_mnemonic(const uint8_t *mnemonic, size_t mnemonic_length,
  const uint8_t *passphrase, size_t passphrase_length, uint32_t exact_index,
  nrf_limits limits, const uint8_t *blind, size_t blind_length,
  const atomic_bool *cancelled, uint64_t deadline, nr_identity *out);
nrf_code nrf_derive_payload(const uint8_t *plain_payload, size_t length,
  const vault_metadata *metadata, nrf_limits limits, const uint8_t *blind,
  size_t blind_length, const atomic_bool *cancelled, uint64_t deadline,
  nr_identity *out);
const char *nrf_code_name(nrf_code code);
/* Trusted native UI consumer only. Reuses the existing entropy encoder; no
 * retained/getter output. The callback must not log/bridge/copy outside its
 * protected owner and must clear its controllable copies on lifecycle loss. */
typedef int (*nrf_mnemonic_consumer)(void*,const uint8_t*,size_t);
nrf_code nrf_with_mnemonic(const vr_material*,const atomic_bool*,uint64_t,
  nrf_mnemonic_consumer,void*);
#endif
