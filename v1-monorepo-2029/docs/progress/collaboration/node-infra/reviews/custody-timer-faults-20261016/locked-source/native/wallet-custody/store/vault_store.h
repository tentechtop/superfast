#ifndef SUPERFAST_VAULT_STORE_H
#define SUPERFAST_VAULT_STORE_H
#include <stddef.h>
#include <stdint.h>
#include "vault.h"
#include "task_journal.h"

typedef struct vault_store vault_store;
typedef enum {
  VS_OK = 0, VS_NULL, VS_MEMORY, VS_DIRECTORY, VS_CONTAINER, VS_ID,
  VS_CONFLICT, VS_BUSY, VS_STORAGE, VS_CORRUPT, VS_WRITE_UNKNOWN, VS_STOPPED
} vs_code;
typedef struct {
  vault_blob blob;
  int present;
  int durable;
} vs_result;

/* Internal, unverified ciphertext only. Dedicated trusted directory FD; no JS,
 * plaintext, user path, key operation, rotation, deletion or funds permission.
 * Callers provide stable/disjoint buffers and synchronize handle lifetime. */
vs_code vs_open(int directory_fd, vault_store **out);
void vs_close(vault_store *store);
vs_code vs_load(vault_store *store, const uint8_t wallet_id[16], vs_result *out);
vs_code vs_create(vault_store *store, const uint8_t wallet_id[16],
                  const uint8_t *blob, size_t length, vs_result *out);
const char *vs_code_name(vs_code code);
#endif
