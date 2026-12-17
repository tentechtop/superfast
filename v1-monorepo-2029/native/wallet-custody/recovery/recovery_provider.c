#define _POSIX_C_SOURCE 200809L
#include "recovery_provider.h"
#include "recovery_payload.h"
#include "provider.h"
#include <ethash/keccak.h>
#include <mbedtls/md.h>
#include <secp256k1.h>
#include <string.h>
#include <time.h>

typedef int (*native_mac)(void *, const uint8_t *, size_t, const uint8_t *, size_t, uint8_t[64]);
int nr_monotonic_ms(uint64_t *out) {
  struct timespec time;
  if (out == NULL) return 0;
  *out = 0;
  if (clock_gettime(CLOCK_MONOTONIC, &time) != 0 || time.tv_sec < 0 ||
      time.tv_nsec < 0 || time.tv_nsec >= 1000000000L ||
      (uint64_t)time.tv_sec > (UINT64_MAX - 999) / 1000) return 0;
  *out = (uint64_t)time.tv_sec * 1000 + (uint64_t)time.tv_nsec / 1000000;
  return 1;
}
static nr_code check(const atomic_bool *cancelled, uint64_t deadline) {
  uint64_t now;
  if (atomic_load_explicit(cancelled, memory_order_acquire)) return NR_CANCELLED;
  if (!nr_monotonic_ms(&now)) return NR_CLOCK;
  if (now >= deadline) return NR_EXPIRED;
  return NR_OK;
}
static int hmac512(void *unused, const uint8_t *key, size_t key_length,
                   const uint8_t *message, size_t length, uint8_t out[64]) {
  const mbedtls_md_info_t *info = mbedtls_md_info_from_type(MBEDTLS_MD_SHA512);
  (void)unused;
  return info != NULL && mbedtls_md_hmac(info, key, key_length, message, length, out) == 0;
}
static nr_code public_key(const uint8_t scalar[32], const uint8_t blind[32], uint8_t out[65]) {
  nsp_signer *signer = NULL;
  nsp_public_key result;
  nr_code code = NR_PROVIDER;
  vr_clear(&result, sizeof(result));
  if (nsp_signer_create(scalar, 32, blind, 32, &signer) == NSP_OK &&
      nsp_signer_public(signer, &result) == NSP_OK) {
    memcpy(out, result.bytes, 65);
    code = NR_OK;
  }
  nsp_signer_destroy(&signer);
  vr_clear(&result, sizeof(result));
  return code;
}
static nr_code derive(const uint8_t *seed, size_t seed_length, uint32_t index,
                      const uint8_t *blind, size_t blind_length,
                      const atomic_bool *cancelled, uint64_t deadline,
                      nr_identity *out, native_mac mac, void *mac_context) {
  uint8_t seed_copy[64] = {0}, blind_copy[32] = {0}, scalar[32] = {0}, chain[32] = {0};
  uint8_t mac_output[64] = {0}, message[37] = {0}, pub[65] = {0};
  uint32_t path[5] = {UINT32_C(0x8000002c), UINT32_C(0x8000003c), UINT32_C(0x80000000), 0, index};
  nr_identity identity;
  union ethash_hash256 digest;
  nr_code code = NR_NULL;
  size_t step;
  vr_clear(&identity, sizeof(identity));
  vr_clear(&digest, sizeof(digest));
  if (out == NULL) goto done;
  vr_clear(out, sizeof(*out));
  if (seed == NULL || blind == NULL || cancelled == NULL || mac == NULL) goto done;
  code = NR_LENGTH;
  if (seed_length != sizeof(seed_copy) || blind_length != sizeof(blind_copy)) goto done;
  code = NR_INDEX;
  if (index >= UINT32_C(0x80000000)) goto done;
  memcpy(seed_copy, seed, sizeof(seed_copy));
  memcpy(blind_copy, blind, sizeof(blind_copy));
  code = check(cancelled, deadline);
  if (code != NR_OK) goto done;
  code = NR_PROVIDER;
  if (!mac(mac_context, (const uint8_t *)"Bitcoin seed", 12, seed_copy, 64, mac_output)) goto done;
  memcpy(scalar, mac_output, 32);
  memcpy(chain, mac_output + 32, 32);
  code = NR_MASTER_INVALID;
  if (!secp256k1_ec_seckey_verify(secp256k1_context_static, scalar)) goto done;
  for (step = 0; step < 5; ++step) {
    uint32_t child = path[step];
    code = check(cancelled, deadline);
    if (code != NR_OK) goto done;
    vr_clear(message, sizeof(message));
    if (child >= UINT32_C(0x80000000)) memcpy(message + 1, scalar, 32);
    else {
      code = public_key(scalar, blind_copy, pub);
      if (code != NR_OK) goto done;
      message[0] = (uint8_t)(2 | (pub[64] & 1));
      memcpy(message + 1, pub + 1, 32);
    }
    message[33] = (uint8_t)(child >> 24); message[34] = (uint8_t)(child >> 16);
    message[35] = (uint8_t)(child >> 8); message[36] = (uint8_t)child;
    code = NR_PROVIDER;
    if (!mac(mac_context, chain, 32, message, sizeof(message), mac_output)) goto done;
    code = NR_CHILD_INVALID;
    /* libsecp's secret scalar addition accepts IL=0 but rejects IL>=n and
     * zero result. Never use non-constant-time public-point arithmetic here. */
    if (!secp256k1_ec_seckey_tweak_add(secp256k1_context_static, scalar, mac_output)) goto done;
    memcpy(chain, mac_output + 32, 32);
  }
  code = check(cancelled, deadline);
  if (code != NR_OK) goto done;
  code = public_key(scalar, blind_copy, identity.public_key);
  if (code != NR_OK) goto done;
  digest = ethash_keccak256(identity.public_key + 1, 64);
  memcpy(identity.address, digest.bytes + 12, sizeof(identity.address));
  vr_profile_digest(identity.profile_digest);
  identity.account_index = index;
  code = check(cancelled, deadline);
  if (code != NR_OK) goto done;
  memcpy(out, &identity, sizeof(identity));
done:
  if (code != NR_OK && out != NULL) vr_clear(out, sizeof(*out));
  vr_clear(seed_copy, sizeof(seed_copy)); vr_clear(blind_copy, sizeof(blind_copy));
  vr_clear(scalar, sizeof(scalar)); vr_clear(chain, sizeof(chain));
  vr_clear(mac_output, sizeof(mac_output)); vr_clear(message, sizeof(message));
  vr_clear(pub, sizeof(pub)); vr_clear(&digest, sizeof(digest));
  vr_clear(&identity, sizeof(identity));
  return code;
}
nr_code nr_derive_public(const uint8_t *seed, size_t seed_length, uint32_t index,
                         const uint8_t *blind, size_t blind_length,
                         const atomic_bool *cancelled, uint64_t deadline,
                         nr_identity *out) {
  return derive(seed, seed_length, index, blind, blind_length, cancelled, deadline, out, hmac512, NULL);
}

#ifdef NR_PUBLIC_TEST
/* Only the separate public test library compiles this private, per-call seam.
 * The production archive has no injection symbol or mutable provider override. */
#include "recovery_provider_test_seam.h"
nr_code nr_test_derive(const uint8_t seed[64], uint32_t index, const uint8_t blind[32],
                       const atomic_bool *cancelled, uint64_t deadline, nr_identity *out,
                       nr_test_mac mac, void *context) {
  return derive(seed, 64, index, blind, 32, cancelled, deadline, out, mac, context);
}
#endif
