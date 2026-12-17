#ifndef SUPERFAST_NATIVE_TASK_JOURNAL_CANDIDATE_H
#define SUPERFAST_NATIVE_TASK_JOURNAL_CANDIDATE_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

enum { TJ_ID_BYTES = 16, TJ_HEADER_BYTES = 44, TJ_MAX_PAYLOAD_BYTES = 140000 };
#define TJ_MAX_REVISION UINT64_C(9007199254740991)

typedef enum {
  TJ_OK = 0,
  TJ_NULL,
  TJ_JOURNAL_ID,
  TJ_EXPECTED,
  TJ_PAYLOAD_LENGTH,
  TJ_DIRECTORY_POLICY,
  TJ_UNSUPPORTED_FS,
  TJ_FILE_POLICY,
  TJ_BUSY,
  TJ_IO,
  TJ_LIMIT_INPUT,
  TJ_TRUNCATED,
  TJ_MAGIC,
  TJ_VERSION,
  TJ_RESERVED,
  TJ_REVISION,
  TJ_TRAILING,
  TJ_CRC,
  TJ_CONFLICT,
  TJ_REVISION_EXHAUSTED,
  TJ_MEMORY
} tj_code;

typedef struct {
  uint8_t payload[TJ_MAX_PAYLOAD_BYTES];
  size_t payload_length;
  uint64_t revision;
  int present;
  int durable;
} tj_record;

/* Internal opaque, non-secret task data only; no wallet authority or JSON
 * validation. Callers provide a stable private directory FD and actual valid,
 * stable buffers with disjoint inputs/outputs. A record is a value copy, never
 * a borrowed buffer. Every returned failure clears the complete provided out.
 * load missing -> OK and zero out; load present -> durable=0. Only a fully
 * synchronized successful CAS returns durable=1. The flag is a local IO ACK,
 * not authentication, finality, anti-rollback, or a funds permit.
 */
tj_code tj_load(int directory_fd, const uint8_t journal_id[TJ_ID_BYTES],
                tj_record *out);
tj_code tj_compare_and_swap(int directory_fd,
                            const uint8_t journal_id[TJ_ID_BYTES],
                            int expected_present, uint64_t expected_revision,
                            const uint8_t *payload, size_t payload_length,
                            tj_record *out);
const char *tj_code_name(tj_code code);

#ifdef __cplusplus
}
#endif
#endif
