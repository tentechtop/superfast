#include "vault.h"
#include "vault_vectors.h"

#include <stdio.h>
#include <string.h>

enum {
  TEST_MAX_RAW_BYTES = VAULT_MAX_BLOB_BYTES + 1,
  TEST_MAX_CIPHERTEXT_BYTES = VAULT_MAX_CIPHERTEXT_BYTES + 1
};
static size_t assertions = 0;
static size_t failures = 0;
static size_t successes = 0;
static size_t refusals = 0;

static void check(int condition, const char *label) {
  ++assertions;
  if (!condition) {
    ++failures;
    fprintf(stderr, "VAULT_ASSERT %s\n", label);
  }
}

static int digit(char value) {
  if (value >= '0' && value <= '9')
    return value - '0';
  if (value >= 'a' && value <= 'f')
    return value - 'a' + 10;
  return -1;
}

static int decode_hex(const char *text, uint8_t *bytes, size_t capacity,
                      size_t *length) {
  size_t index, size;
  if (text == NULL)
    return 0;
  size = strlen(text);
  if (size % 2 != 0 || size / 2 > capacity)
    return 0;
  *length = size / 2;
  for (index = 0; index < *length; ++index) {
    int high = digit(text[index * 2]), low = digit(text[index * 2 + 1]);
    if (high < 0 || low < 0)
      return 0;
    bytes[index] = (uint8_t)(high * 16 + low);
  }
  return 1;
}

static int fixed_hex(const char *text, uint8_t *bytes, size_t size) {
  size_t length = 0;
  return decode_hex(text, bytes, size, &length) && length == size;
}

static int safe_id(const char *text) {
  size_t index;
  if (text == NULL || text[0] == '\0' || strlen(text) > 160)
    return 0;
  for (index = 0; text[index] != '\0'; ++index) {
    if (!((text[index] >= 'a' && text[index] <= 'z') ||
          (text[index] >= 'A' && text[index] <= 'Z') ||
          (text[index] >= '0' && text[index] <= '9') || text[index] == '-' ||
          text[index] == '_'))
      return 0;
  }
  return 1;
}

static int all_zero(const void *input, size_t size) {
  const uint8_t *bytes = (const uint8_t *)input;
  size_t index;
  for (index = 0; index < size; ++index)
    if (bytes[index] != 0)
      return 0;
  return 1;
}

static int metadata_from_vector(const vault_metadata_vector *input,
                                vault_metadata *output) {
  if (input == NULL)
    return 0;
  memset(output, 0, sizeof(*output));
  output->container_version = input->container_version;
  output->local_aead_suite = input->local_aead_suite;
  output->account_index = input->account_index;
  return fixed_hex(input->wallet_id_hex, output->wallet_id,
                   sizeof(output->wallet_id)) &&
         fixed_hex(input->profile_digest_hex, output->profile_digest,
                   sizeof(output->profile_digest)) &&
         fixed_hex(input->public_key_hex, output->public_key,
                   sizeof(output->public_key)) &&
         fixed_hex(input->address_hex, output->address,
                   sizeof(output->address)) &&
         fixed_hex(input->nonce_hex, output->nonce, sizeof(output->nonce));
}

static int metadata_equal(const vault_metadata *left,
                          const vault_metadata *right) {
  return left->container_version == right->container_version &&
         left->local_aead_suite == right->local_aead_suite &&
         left->account_index == right->account_index &&
         memcmp(left->wallet_id, right->wallet_id, sizeof(left->wallet_id)) ==
             0 &&
         memcmp(left->profile_digest, right->profile_digest,
                sizeof(left->profile_digest)) == 0 &&
         memcmp(left->public_key, right->public_key,
                sizeof(left->public_key)) == 0 &&
         memcmp(left->address, right->address, sizeof(left->address)) == 0 &&
         memcmp(left->nonce, right->nonce, sizeof(left->nonce)) == 0;
}

static void print_hex(const uint8_t *bytes, size_t length) {
  static const char alphabet[] = "0123456789abcdef";
  size_t index;
  for (index = 0; index < length; ++index) {
    putchar(alphabet[bytes[index] >> 4]);
    putchar(alphabet[bytes[index] & 15]);
  }
}

static void compare_record(const vault_record *actual,
                           const vault_fields_vector *expected,
                           const char *expected_aad) {
  vault_metadata metadata;
  uint8_t aad[VAULT_AAD_BYTES], ciphertext[VAULT_MAX_CIPHERTEXT_BYTES];
  size_t ciphertext_length = 0;
  if (expected == NULL || expected->meaning == NULL ||
      !metadata_from_vector(&expected->metadata, &metadata) ||
      !fixed_hex(expected_aad, aad, sizeof(aad)) ||
      !decode_hex(expected->metadata.ciphertext_hex, ciphertext,
                  sizeof(ciphertext), &ciphertext_length)) {
    check(0, "EXPECTED_FIELDS_LAYOUT");
    return;
  }
  check(metadata_equal(&actual->metadata, &metadata), "ALL_METADATA_FIELDS");
  check(memcmp(actual->aad, aad, sizeof(aad)) == 0, "FULL_AAD_BYTES");
  check(actual->ciphertext_length == expected->ciphertext_length &&
            actual->ciphertext_length == ciphertext_length &&
            memcmp(actual->ciphertext, ciphertext, ciphertext_length) == 0,
        "FULL_CIPHERTEXT_VALUE");
  check(strcmp(actual->meaning, expected->meaning) == 0 &&
            strcmp(actual->meaning, "unverified_ciphertext") == 0 &&
            actual->format_parsed == expected->format_parsed &&
            actual->format_parsed == 1,
        "STRUCTURE_ONLY_MEANING");
  check(actual->authenticated == expected->authenticated &&
            actual->secrets_available == expected->secrets_available &&
            actual->funds_authorized == expected->funds_authorized &&
            actual->authenticated == 0 && actual->secrets_available == 0 &&
            actual->funds_authorized == 0,
        "NO_AUTHORITY_UPGRADE");
  check(all_zero(actual->ciphertext + actual->ciphertext_length,
                 VAULT_MAX_CIPHERTEXT_BYTES - actual->ciphertext_length),
        "UNUSED_CIPHERTEXT_ZERO");
}

static void print_success(const char *id, const char *mode,
                          const vault_blob *blob, const vault_record *record) {
  printf("{\"id\":\"%s\",\"mode\":\"%s\",\"actualCode\":\"OK\",\"blobHex\":\"",
         id, mode);
  print_hex(blob->bytes, blob->length);
  printf("\",\"aadHex\":\"");
  print_hex(record->aad, sizeof(record->aad));
  printf("\",\"fields\":{\"containerVersion\":%u,\"localAEADSuite\":%u,"
         "\"walletIDHex\":\"",
         (unsigned)record->metadata.container_version,
         (unsigned)record->metadata.local_aead_suite);
  print_hex(record->metadata.wallet_id, sizeof(record->metadata.wallet_id));
  printf("\",\"profileDigestHex\":\"");
  print_hex(record->metadata.profile_digest,
            sizeof(record->metadata.profile_digest));
  printf("\",\"accountIndex\":%lu,\"publicKeyHex\":\"",
         (unsigned long)record->metadata.account_index);
  print_hex(record->metadata.public_key, sizeof(record->metadata.public_key));
  printf("\",\"addressHex\":\"");
  print_hex(record->metadata.address, sizeof(record->metadata.address));
  printf("\",\"nonceHex\":\"");
  print_hex(record->metadata.nonce, sizeof(record->metadata.nonce));
  printf("\",\"ciphertextAndTagHex\":\"");
  print_hex(record->ciphertext, record->ciphertext_length);
  printf(
      "\",\"ciphertextLength\":%zu,\"meaning\":\"%s\",\"formatParsed\":%s,"
      "\"authenticated\":%s,\"secretsAvailable\":%s,\"fundsAuthorized\":%s}}\n",
      record->ciphertext_length, record->meaning,
      record->format_parsed ? "true" : "false",
      record->authenticated ? "true" : "false",
      record->secrets_available ? "true" : "false",
      record->funds_authorized ? "true" : "false");
}

static void test_vectors(void) {
  size_t index, encodes = 0, decodes = 0;
  check(VAULT_VECTOR_COUNT == 47, "FIXED_PUBLIC_VECTOR_COUNT");
  for (index = 0; index < VAULT_VECTOR_COUNT; ++index) {
    const vault_vector *fact = &vault_vectors[index];
    vault_limits limits = {fact->max_blob_bytes, fact->max_ciphertext_bytes};
    vault_blob blob, expected_blob;
    vault_record record;
    vault_metadata metadata, metadata_before;
    uint8_t input[TEST_MAX_RAW_BYTES], input_before[TEST_MAX_RAW_BYTES];
    size_t input_length = 0, expected_length = 0;
    vault_code code;
    memset(&blob, 0xa5, sizeof(blob));
    memset(&record, 0xa5, sizeof(record));
    memset(&expected_blob, 0, sizeof(expected_blob));
    if (!safe_id(fact->id) || fact->expected_code == NULL ||
        fact->mode == NULL) {
      check(0, "PUBLIC_VECTOR_ID_LAYOUT");
      continue;
    }
    if (strcmp(fact->mode, "encode") == 0) {
      ++encodes;
      if (!metadata_from_vector(fact->metadata, &metadata) ||
          !decode_hex(fact->metadata->ciphertext_hex, input,
                      TEST_MAX_CIPHERTEXT_BYTES, &input_length)) {
        check(0, "ENCODE_INPUT_LAYOUT");
        continue;
      }
      memcpy(&metadata_before, &metadata, sizeof(metadata));
      memcpy(input_before, input, input_length);
      code = vault_encode(&metadata, input, input_length, limits, &blob);
      check(memcmp(&metadata_before, &metadata, sizeof(metadata)) == 0 &&
                memcmp(input_before, input, input_length) == 0,
            "ENCODE_INPUT_UNCHANGED");
    } else if (strcmp(fact->mode, "decode") == 0) {
      ++decodes;
      if (!decode_hex(fact->raw_hex, input, sizeof(input), &input_length)) {
        check(0, "DECODE_INPUT_LAYOUT");
        continue;
      }
      memcpy(input_before, input, input_length);
      code = vault_decode(input, input_length, limits, &record);
      check(memcmp(input_before, input, input_length) == 0,
            "DECODE_INPUT_UNCHANGED");
    } else {
      check(0, "UNKNOWN_PUBLIC_VECTOR_MODE");
      continue;
    }

    check(strcmp(vault_code_name(code), fact->expected_code) == 0,
          "EXACT_REFUSAL_PRIORITY");
    if (code != VAULT_OK) {
      ++refusals;
      if (strcmp(fact->mode, "encode") == 0)
        check(all_zero(&blob, sizeof(blob)), "ENCODE_WHOLE_OUTPUT_ZERO");
      else
        check(all_zero(&record, sizeof(record)), "DECODE_WHOLE_OUTPUT_ZERO");
      printf("{\"id\":\"%s\",\"mode\":\"%s\",\"actualCode\":\"%s\",\"blobHex\":"
             "null,\"aadHex\":null,\"fields\":null}\n",
             fact->id, fact->mode, vault_code_name(code));
      continue;
    }
    ++successes;
    if (fact->expected_fields == NULL || fact->expected_blob_hex == NULL ||
        fact->expected_aad_hex == NULL ||
        !decode_hex(fact->expected_blob_hex, expected_blob.bytes,
                    sizeof(expected_blob.bytes), &expected_length)) {
      check(0, "EXPECTED_SUCCESS_LAYOUT");
      continue;
    }
    expected_blob.length = expected_length;
    if (strcmp(fact->mode, "encode") == 0) {
      check(blob.length == expected_length &&
                memcmp(blob.bytes, expected_blob.bytes, expected_length) == 0,
            "ENCODE_FULL_BLOB");
      check(all_zero(blob.bytes + blob.length,
                     VAULT_MAX_BLOB_BYTES - blob.length),
            "UNUSED_BLOB_ZERO");
      check(vault_decode(blob.bytes, blob.length, vault_default_limits(),
                         &record) == VAULT_OK,
            "ACTUAL_ENCODE_TO_DECODE");
    } else {
      check(input_length == expected_length &&
                memcmp(input, expected_blob.bytes, expected_length) == 0,
            "DECODE_FULL_INDEPENDENT_BLOB");
      check(vault_encode(&record.metadata, record.ciphertext,
                         record.ciphertext_length, vault_default_limits(),
                         &blob) == VAULT_OK,
            "ACTUAL_DECODE_TO_ENCODE");
      check(blob.length == expected_length &&
                memcmp(blob.bytes, expected_blob.bytes, expected_length) == 0,
            "REENCODE_FULL_BLOB");
    }
    compare_record(&record, fact->expected_fields, fact->expected_aad_hex);
    print_success(fact->id, fact->mode, &blob, &record);
  }
  check(encodes == 15 && decodes == 32 && successes == 8 && refusals == 39,
        "PUBLIC_VECTOR_COVERAGE_COUNTS");
}

static void test_null_and_copy(void) {
  vault_limits limits = vault_default_limits();
  vault_metadata metadata;
  vault_blob blob, saved_blob;
  vault_record record, saved_record, second;
  uint8_t ciphertext[17] = {0};
  uint8_t raw[VAULT_MAX_BLOB_BYTES];
  size_t index;
  const vault_vector *positive = NULL;
  check(limits.max_blob_bytes == 4277 && limits.max_ciphertext_bytes == 4112,
        "DEFAULT_FIXED_BUDGETS");
  for (index = 0; index < VAULT_VECTOR_COUNT; ++index) {
    if (strcmp(vault_vectors[index].mode, "encode") == 0 &&
        strcmp(vault_vectors[index].expected_code, "OK") == 0) {
      positive = &vault_vectors[index];
      break;
    }
  }
  if (positive == NULL ||
      !metadata_from_vector(positive->metadata, &metadata)) {
    check(0, "COPY_INPUT_PUBLIC_METADATA");
    return;
  }
  memset(&blob, 0xa5, sizeof(blob));
  check(vault_encode(NULL, ciphertext, sizeof(ciphertext), limits, &blob) ==
                VAULT_NULL &&
            all_zero(&blob, sizeof(blob)),
        "NULL_METADATA_ZERO_BLOB");
  memset(&blob, 0xa5, sizeof(blob));
  check(vault_encode(&metadata, NULL, sizeof(ciphertext), limits, &blob) ==
                VAULT_NULL &&
            all_zero(&blob, sizeof(blob)),
        "NULL_CIPHERTEXT_ZERO_BLOB");
  check(vault_encode(&metadata, ciphertext, sizeof(ciphertext), limits, NULL) ==
            VAULT_NULL,
        "NULL_ENCODE_OUTPUT");
  memset(&record, 0xa5, sizeof(record));
  check(vault_decode(NULL, 0, limits, &record) == VAULT_NULL &&
            all_zero(&record, sizeof(record)),
        "NULL_RAW_ZERO_RECORD");
  check(vault_decode(ciphertext, sizeof(ciphertext), limits, NULL) ==
            VAULT_NULL,
        "NULL_DECODE_OUTPUT");
  limits.max_blob_bytes = 0;
  memset(&record, 0xa5, sizeof(record));
  check(vault_decode(NULL, 0, limits, &record) == VAULT_NULL &&
            all_zero(&record, sizeof(record)),
        "NULL_BEFORE_CONFIG");
  memset(&record, 0xa5, sizeof(record));
  check(vault_decode(ciphertext, sizeof(ciphertext), limits, &record) ==
                VAULT_LIMIT_CONFIG &&
            all_zero(&record, sizeof(record)),
        "CONFIG_BEFORE_TRUNCATED");
  limits = vault_default_limits();
  check(vault_encode(&metadata, ciphertext, sizeof(ciphertext), limits,
                     &blob) == VAULT_OK,
        "COPY_ENCODE");
  memcpy(&saved_blob, &blob, sizeof(blob));
  metadata.wallet_id[0] ^= 1;
  ciphertext[0] ^= 1;
  check(memcmp(&blob, &saved_blob, sizeof(blob)) == 0,
        "ENCODE_VALUE_NOT_BORROWED");
  memcpy(raw, blob.bytes, blob.length);
  check(vault_decode(raw, blob.length, limits, &record) == VAULT_OK,
        "COPY_FIRST_DECODE");
  memcpy(&saved_record, &record, sizeof(record));
  check(vault_decode(raw, blob.length, limits, &second) == VAULT_OK,
        "COPY_SECOND_DECODE");
  memset(raw, 0, blob.length);
  check(memcmp(&record, &saved_record, sizeof(record)) == 0,
        "DECODE_INPUT_NOT_BORROWED");
  record.aad[12] ^= 1;
  check(record.metadata.wallet_id[0] == saved_record.metadata.wallet_id[0],
        "AAD_METADATA_SEPARATE_VALUES");
  record.metadata.wallet_id[0] ^= 1;
  record.ciphertext[0] ^= 1;
  record.meaning[0] ^= 1;
  check(memcmp(&second, &saved_record, sizeof(second)) == 0,
        "INDEPENDENT_DECODE_VALUES");
  check(second.format_parsed == 1 && second.authenticated == 0 &&
            second.secrets_available == 0 && second.funds_authorized == 0,
        "COPIED_RECORD_NO_AUTHORITY");
  check(strcmp(vault_code_name((vault_code)999), "INTERNAL") == 0,
        "UNKNOWN_CODE_FIXED");
}

int main(void) {
  test_vectors();
  test_null_and_copy();
  printf("{\"result\":\"%s\",\"cases\":%u,\"successes\":%zu,\"refusals\":%zu,"
         "\"assertions\":%zu,\"failures\":%zu}\n",
         failures == 0 ? "passed" : "failed", (unsigned)VAULT_VECTOR_COUNT,
         successes, refusals, assertions, failures);
  return failures == 0 ? 0 : 1;
}
