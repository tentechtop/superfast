#include "nsp_vectors.h"
#include "provider.h"

#include <stdio.h>
#include <string.h>

static size_t assertions = 0;
static size_t failures = 0;

static void check(int condition, const char *fixed_label) {
  ++assertions;
  if (!condition) {
    ++failures;
    fprintf(stderr, "NSP_ASSERT %s\n", fixed_label);
  }
}

static int digit(char value) {
  if (value >= '0' && value <= '9')
    return value - '0';
  if (value >= 'a' && value <= 'f')
    return value - 'a' + 10;
  return -1;
}

static int decode_hex(const char *text, uint8_t *out, size_t size) {
  size_t index;
  if (text == NULL || strlen(text) != size * 2)
    return 0;
  for (index = 0; index < size; ++index) {
    int high = digit(text[index * 2]);
    int low = digit(text[index * 2 + 1]);
    if (high < 0 || low < 0)
      return 0;
    out[index] = (uint8_t)(high * 16 + low);
  }
  return 1;
}

static void encode_hex(const uint8_t *bytes, size_t size, char *out) {
  static const char alphabet[] = "0123456789abcdef";
  size_t index;
  for (index = 0; index < size; ++index) {
    out[index * 2] = alphabet[bytes[index] >> 4];
    out[index * 2 + 1] = alphabet[bytes[index] & 15];
  }
  out[size * 2] = '\0';
}

static int all_zero(const void *value, size_t size) {
  const uint8_t *bytes = (const uint8_t *)value;
  size_t index;
  for (index = 0; index < size; ++index)
    if (bytes[index] != 0)
      return 0;
  return 1;
}

static int safe_id(const char *id) {
  size_t index;
  if (id == NULL || id[0] == '\0' || strlen(id) > 100)
    return 0;
  for (index = 0; id[index] != '\0'; ++index) {
    if (!((id[index] >= 'a' && id[index] <= 'z') ||
          (id[index] >= '0' && id[index] <= '9') || id[index] == '-'))
      return 0;
  }
  return 1;
}

static void test_vectors(void) {
  size_t index;
  nsp_signature signatures[NSP_VECTOR_COUNT];
  size_t zero_index = NSP_VECTOR_COUNT;
  size_t order_index = NSP_VECTOR_COUNT;
  size_t plus_one_index = NSP_VECTOR_COUNT;

  memset(signatures, 0, sizeof(signatures));
  check(NSP_VECTOR_COUNT == 9, "FIXED_VECTOR_COUNT");
  for (index = 0; index < NSP_VECTOR_COUNT; ++index) {
    const nsp_vector *fact = &nsp_vectors[index];
    uint8_t scalar[32] = {0}, scalar_before[32] = {0};
    uint8_t digest[32] = {0}, digest_before[32] = {0};
    uint8_t blind[32], blind_before[32], different_blind[32];
    nsp_public_key public_key = {{0}}, second_public = {{0}};
    nsp_signature signature = {{0}}, repeated = {{0}},
                  differently_blinded = {{0}};
    uint8_t expected_public[65] = {0}, expected_signature[65] = {0};
    nsp_signer *signer = NULL, *second_signer = NULL;
    nsp_code code;
    char public_hex[131], signature_hex[131];

    if (!safe_id(fact->id) ||
        !decode_hex(fact->scalar_hex, scalar, sizeof(scalar)) ||
        !decode_hex(fact->digest_hex, digest, sizeof(digest)) ||
        !decode_hex(fact->public_hex, expected_public,
                    sizeof(expected_public)) ||
        !decode_hex(fact->signature_hex, expected_signature,
                    sizeof(expected_signature))) {
      check(0, "PUBLIC_HEADER_LAYOUT");
      continue;
    }
    memcpy(scalar_before, scalar, sizeof(scalar));
    memcpy(digest_before, digest, sizeof(digest));
    memset(blind, 0x55, sizeof(blind));
    memcpy(blind_before, blind, sizeof(blind));
    memset(different_blind, 0xa7, sizeof(different_blind));
    code = nsp_signer_create(scalar, sizeof(scalar), blind, sizeof(blind),
                             &signer);
    check(code == NSP_OK && signer != NULL, "PUBLIC_SIGNER_CREATE");
    check(memcmp(scalar, scalar_before, sizeof(scalar)) == 0 &&
              memcmp(blind, blind_before, sizeof(blind)) == 0,
          "CREATE_INPUT_UNCHANGED");
    /* Destroy caller copies before use: the signer must own its scalar. */
    memset(scalar, 0, sizeof(scalar));
    memset(blind, 0, sizeof(blind));
    check(nsp_signer_public(signer, &public_key) == NSP_OK, "PUBLIC_KEY_READ");
    check(memcmp(public_key.bytes, expected_public, sizeof(expected_public)) ==
              0,
          "FULL_INDEPENDENT_PUBLIC_KEY");
    check(nsp_signer_sign_digest(signer, digest, sizeof(digest), &signature) ==
              NSP_OK,
          "DIGEST_SIGNATURE");
    check(memcmp(signature.bytes, expected_signature,
                 sizeof(expected_signature)) == 0,
          "FULL_INDEPENDENT_RFC6979_SIGNATURE");
    check(memcmp(digest, digest_before, sizeof(digest)) == 0,
          "DIGEST_INPUT_UNCHANGED");
    check(nsp_signer_sign_digest(signer, digest, sizeof(digest), &repeated) ==
                  NSP_OK &&
              memcmp(repeated.bytes, signature.bytes,
                     sizeof(signature.bytes)) == 0,
          "REPEAT_DETERMINISTIC");
    check(nsp_signer_create(scalar_before, sizeof(scalar_before),
                            different_blind, sizeof(different_blind),
                            &second_signer) == NSP_OK,
          "DISTINCT_BLINDING_CREATE");
    check(nsp_signer_public(second_signer, &second_public) == NSP_OK &&
              memcmp(second_public.bytes, public_key.bytes,
                     sizeof(public_key.bytes)) == 0,
          "BLINDING_PUBLIC_INVARIANCE");
    check(nsp_signer_sign_digest(second_signer, digest, sizeof(digest),
                                 &differently_blinded) == NSP_OK &&
              memcmp(differently_blinded.bytes, signature.bytes,
                     sizeof(signature.bytes)) == 0,
          "BLINDING_SIGNATURE_INVARIANCE");
    public_key.bytes[0] ^= 1;
    signature.bytes[0] ^= 1;
    check(nsp_signer_public(signer, &public_key) == NSP_OK &&
              memcmp(public_key.bytes, expected_public,
                     sizeof(expected_public)) == 0 &&
              nsp_signer_sign_digest(signer, digest, sizeof(digest),
                                     &signature) == NSP_OK &&
              memcmp(signature.bytes, expected_signature,
                     sizeof(expected_signature)) == 0,
          "PUBLIC_RESULT_COPY_ISOLATION");
    signatures[index] = signature;
    if (strcmp(fact->id, "public-digest-zero") == 0)
      zero_index = index;
    if (strcmp(fact->id, "public-digest-order") == 0)
      order_index = index;
    if (strcmp(fact->id, "public-digest-order-plus-one") == 0)
      plus_one_index = index;
    encode_hex(public_key.bytes, sizeof(public_key.bytes), public_hex);
    encode_hex(signature.bytes, sizeof(signature.bytes), signature_hex);
    /* Only public output leaves this standalone test executable. */
    printf("{\"id\":\"%s\",\"publicKeyHex\":\"%s\",\"signatureHex\":\"%s\"}\n",
           fact->id, public_hex, signature_hex);
    nsp_signer_destroy(&signer);
    nsp_signer_destroy(&second_signer);
    check(signer == NULL && second_signer == NULL,
          "DESTROY_NULLS_OWNING_SLOTS");
    nsp_signer_destroy(&signer);
    memset(scalar_before, 0, sizeof(scalar_before));
    memset(blind_before, 0, sizeof(blind_before));
    memset(different_blind, 0, sizeof(different_blind));
  }
  check(zero_index < NSP_VECTOR_COUNT && order_index < NSP_VECTOR_COUNT &&
            plus_one_index < NSP_VECTOR_COUNT,
        "BITS2OCTETS_ANCHOR_IDS");
  if (zero_index < NSP_VECTOR_COUNT && order_index < NSP_VECTOR_COUNT &&
      plus_one_index < NSP_VECTOR_COUNT) {
    check(memcmp(signatures[zero_index].bytes, signatures[order_index].bytes,
                 NSP_SIGNATURE_BYTES) == 0,
          "ZERO_AND_ORDER_BITS2OCTETS_EQUIVALENCE");
    check(memcmp(signatures[zero_index].bytes, signatures[plus_one_index].bytes,
                 NSP_SIGNATURE_BYTES) != 0,
          "ORDER_PLUS_ONE_BITS2OCTETS_DIFFERENCE");
  }
}

static void test_refusals(void) {
  static const char *invalid_scalars[] = {
      "0000000000000000000000000000000000000000000000000000000000000000",
      "fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141",
      "fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364142",
      "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"};
  static const size_t bad_lengths[] = {0, 31, 33, 64};
  uint8_t scalar[64] = {0}, blind[64] = {0}, digest[64] = {0};
  size_t index;
  nsp_signer *signer = NULL;
  nsp_public_key public_key;
  nsp_signature signature;

  scalar[31] = 1;
  memset(blind, 0x55, sizeof(blind));
  check(nsp_signer_create(NULL, 32, blind, 32, &signer) == NSP_NULL_ARGUMENT &&
            signer == NULL,
        "NULL_SCALAR_ZERO_SIGNER");
  check(nsp_signer_create(scalar, 32, NULL, 32, &signer) == NSP_NULL_ARGUMENT &&
            signer == NULL,
        "NULL_BLIND_ZERO_SIGNER");
  check(nsp_signer_create(scalar, 32, blind, 32, NULL) == NSP_NULL_ARGUMENT,
        "NULL_CREATE_OUTPUT");
  for (index = 0; index < sizeof(bad_lengths) / sizeof(bad_lengths[0]);
       ++index) {
    check(nsp_signer_create(scalar, bad_lengths[index], blind, 32, &signer) ==
                  NSP_LENGTH &&
              signer == NULL,
          "SCALAR_LENGTH_ZERO_SIGNER");
    check(nsp_signer_create(scalar, 32, blind, bad_lengths[index], &signer) ==
                  NSP_LENGTH &&
              signer == NULL,
          "BLIND_LENGTH_ZERO_SIGNER");
  }
  for (index = 0; index < sizeof(invalid_scalars) / sizeof(invalid_scalars[0]);
       ++index) {
    uint8_t invalid[32], original[32];
    check(decode_hex(invalid_scalars[index], invalid, sizeof(invalid)),
          "INVALID_SCALAR_LAYOUT");
    memcpy(original, invalid, sizeof(original));
    check(nsp_signer_create(invalid, sizeof(invalid), blind, 32, &signer) ==
                  NSP_KEY_RANGE &&
              signer == NULL,
          "SCALAR_RANGE_ZERO_SIGNER");
    check(memcmp(invalid, original, sizeof(invalid)) == 0,
          "REFUSAL_INPUT_UNCHANGED");
  }
  check(nsp_signer_create(scalar, 32, blind, 32, &signer) == NSP_OK,
        "REFUSAL_LIVE_CONTEXT_CREATE");
  for (index = 0; index < sizeof(bad_lengths) / sizeof(bad_lengths[0]);
       ++index) {
    memset(&signature, 0xa5, sizeof(signature));
    check(nsp_signer_sign_digest(signer, digest, bad_lengths[index],
                                 &signature) == NSP_LENGTH &&
              all_zero(&signature, sizeof(signature)),
          "DIGEST_LENGTH_WHOLE_ZERO");
  }
  memset(&signature, 0xa5, sizeof(signature));
  check(nsp_signer_sign_digest(signer, NULL, 32, &signature) ==
                NSP_NULL_ARGUMENT &&
            all_zero(&signature, sizeof(signature)),
        "NULL_DIGEST_WHOLE_ZERO");
  check(nsp_signer_sign_digest(signer, digest, 32, NULL) == NSP_NULL_ARGUMENT,
        "NULL_SIGNATURE_OUTPUT");
  check(nsp_signer_public(signer, NULL) == NSP_NULL_ARGUMENT,
        "NULL_PUBLIC_OUTPUT");
  nsp_signer_destroy(&signer);
  memset(&signature, 0xa5, sizeof(signature));
  check(nsp_signer_sign_digest(signer, digest, 32, &signature) == NSP_CONTEXT &&
            all_zero(&signature, sizeof(signature)),
        "NULL_CONTEXT_SIGNATURE_ZERO");
  memset(&public_key, 0xa5, sizeof(public_key));
  check(nsp_signer_public(signer, &public_key) == NSP_CONTEXT &&
            all_zero(&public_key, sizeof(public_key)),
        "NULL_CONTEXT_PUBLIC_ZERO");
  nsp_signer_destroy(NULL);
  nsp_signer_destroy(&signer);
  check(strcmp(nsp_code_name((nsp_code)999), "INTERNAL") == 0,
        "UNKNOWN_ERROR_CODE_FIXED");
  check(strcmp(nsp_code_name(NSP_RECOVERY_ID), "RECOVERY_ID") == 0 &&
            strcmp(nsp_code_name(NSP_HIGH_S), "HIGH_S") == 0,
        "RARE_REFUSAL_CODES_FIXED");
}

int main(void) {
  test_vectors();
  test_refusals();
  printf("{\"result\":\"%s\",\"vectors\":%u,\"assertions\":%zu,\"failures\":%"
         "zu}\n",
         failures == 0 ? "passed" : "failed", (unsigned)NSP_VECTOR_COUNT,
         assertions, failures);
  return failures == 0 ? 0 : 1;
}
