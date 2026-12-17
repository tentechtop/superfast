#ifndef SUPERFAST_RECOVERY_PROVIDER_H
#define SUPERFAST_RECOVERY_PROVIDER_H
#include <stddef.h>
#include <stdint.h>
#include <stdatomic.h>

typedef struct {
  uint8_t profile_digest[32];
  uint32_t account_index;
  uint8_t public_key[65];
  uint8_t address[20];
} nr_identity;
typedef enum {
  NR_OK = 0, NR_NULL, NR_LENGTH, NR_INDEX, NR_CANCELLED, NR_EXPIRED,
  NR_CLOCK, NR_MASTER_INVALID, NR_CHILD_INVALID, NR_PROVIDER
} nr_code;

/* Internal native minimum segment: BIP39-produced 64-byte seed -> exact five
 * BIP32 children -> public identity only. No normalization, PBKDF2, wallet
 * creation/import, signer handle, storage or funds authority is exposed here.
 * Live disjoint buffers/lifetimes are the trusted caller's responsibility.
 * blind must be 32 fresh CSPRNG bytes from the native host for real secrets;
 * cancellation/deadline belong to that same host, never model/JS assertions.
 * Failures clear the entire output; invalid children never skip an index.
 */
int nr_monotonic_ms(uint64_t *out);
nr_code nr_derive_public(const uint8_t *seed, size_t seed_length,
                        uint32_t exact_index, const uint8_t *blind,
                        size_t blind_length, const atomic_bool *cancelled,
                        uint64_t deadline_ms, nr_identity *out);
#endif
