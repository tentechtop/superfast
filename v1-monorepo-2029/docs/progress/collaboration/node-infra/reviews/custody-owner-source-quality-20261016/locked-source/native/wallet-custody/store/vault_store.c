#define _GNU_SOURCE 1
#include "vault_store.h"
#include <fcntl.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

struct vault_store { int directory; int stopped; pthread_mutex_t lock; };

static int valid_id(const uint8_t id[16]) {
  unsigned all = 0;
  size_t i;
  for (i = 0; i < 16; ++i) all |= id[i];
  return all != 0;
}

vs_code vs_open(int directory_fd, vault_store **out) {
  struct stat info;
  vault_store *store;
  int owned;
  if (out == NULL) return VS_NULL;
  *out = NULL;
  owned = fcntl(directory_fd, F_DUPFD_CLOEXEC, 0);
  if (owned < 0) return VS_DIRECTORY;
  if (fstat(owned, &info) != 0 || !S_ISDIR(info.st_mode) ||
      info.st_uid != geteuid() || (info.st_mode & 07777) != 0700) {
    close(owned); return VS_DIRECTORY;
  }
  store = calloc(1, sizeof(*store));
  if (store == NULL) { close(owned); return VS_MEMORY; }
  if (pthread_mutex_init(&store->lock, NULL) != 0) {
    close(owned); free(store); return VS_MEMORY;
  }
  store->directory = owned;
  *out = store;
  return VS_OK;
}

void vs_close(vault_store *store) {
  if (store == NULL) return;
  /* No concurrent users may outlive destruction of an opaque native handle. */
  close(store->directory);
  pthread_mutex_destroy(&store->lock);
  memset(store, 0, sizeof(*store));
  free(store);
}

static vs_code parsed(const uint8_t id[16], const uint8_t *bytes, size_t length) {
  vault_record record;
  vault_code code = vault_decode(bytes, length, vault_default_limits(), &record);
  if (code != VAULT_OK) return VS_CONTAINER;
  if (memcmp(id, record.metadata.wallet_id, 16) != 0) return VS_ID;
  return VS_OK;
}

vs_code vs_load(vault_store *store, const uint8_t wallet_id[16], vs_result *out) {
  uint8_t id[16];
  tj_record *record;
  tj_code storage;
  vs_code code = VS_OK;
  if (out == NULL) return VS_NULL;
  memset(out, 0, sizeof(*out));
  if (store == NULL || wallet_id == NULL) return VS_NULL;
  memcpy(id, wallet_id, 16);
  if (!valid_id(id)) return VS_ID;
  record = calloc(1, sizeof(*record));
  if (record == NULL) return VS_MEMORY;
  if (pthread_mutex_lock(&store->lock) != 0) { free(record); return VS_STORAGE; }
  if (store->stopped) { code = VS_STOPPED; goto done; }
  storage = tj_load(store->directory, id, record);
  if (storage == TJ_BUSY) { code = VS_BUSY; goto done; }
  if (storage != TJ_OK) { store->stopped = 1; code = VS_STORAGE; goto done; }
  if (!record->present) goto done;
  if (record->durable || record->revision != 0 || record->payload_length > VAULT_MAX_BLOB_BYTES ||
      parsed(id, record->payload, record->payload_length) != VS_OK) {
    store->stopped = 1; code = VS_CORRUPT; goto done;
  }
  memcpy(out->blob.bytes, record->payload, record->payload_length);
  out->blob.length = record->payload_length;
  out->present = 1;
done:
  pthread_mutex_unlock(&store->lock);
  free(record);
  if (code != VS_OK) memset(out, 0, sizeof(*out));
  return code;
}

vs_code vs_create(vault_store *store, const uint8_t wallet_id[16],
                  const uint8_t *blob, size_t length, vs_result *out) {
  uint8_t id[16];
  vault_blob owned;
  tj_record *record;
  tj_code storage;
  vs_code code;
  if (out == NULL) return VS_NULL;
  memset(out, 0, sizeof(*out));
  if (store == NULL || wallet_id == NULL || blob == NULL) return VS_NULL;
  memcpy(id, wallet_id, 16);
  if (!valid_id(id)) return VS_ID;
  if (length > sizeof(owned.bytes)) return VS_CONTAINER;
  memset(&owned, 0, sizeof(owned));
  memcpy(owned.bytes, blob, length); owned.length = length;
  code = parsed(id, owned.bytes, owned.length);
  if (code != VS_OK) return code;
  record = calloc(1, sizeof(*record));
  if (record == NULL) return VS_MEMORY;
  if (pthread_mutex_lock(&store->lock) != 0) { free(record); return VS_STORAGE; }
  if (store->stopped) { code = VS_STOPPED; goto done; }
  storage = tj_compare_and_swap(store->directory, id, 0, 0, owned.bytes, owned.length, record);
  if (storage == TJ_CONFLICT) { code = VS_CONFLICT; goto done; }
  if (storage == TJ_BUSY) { code = VS_BUSY; goto done; }
  if (storage != TJ_OK) {
    store->stopped = 1;
    code = storage == TJ_IO || storage == TJ_MEMORY ? VS_WRITE_UNKNOWN : VS_STORAGE;
    goto done;
  }
  if (!record->present || !record->durable || record->revision != 0 ||
      record->payload_length != owned.length || memcmp(record->payload, owned.bytes, owned.length) != 0) {
    store->stopped = 1; code = VS_WRITE_UNKNOWN; goto done;
  }
  memcpy(&out->blob, &owned, sizeof(owned));
  out->present = 1; out->durable = 1; code = VS_OK;
done:
  pthread_mutex_unlock(&store->lock);
  free(record);
  if (code != VS_OK) memset(out, 0, sizeof(*out));
  return code;
}

const char *vs_code_name(vs_code code) {
  switch (code) {
  case VS_OK: return "OK"; case VS_NULL: return "NULL";
  case VS_MEMORY: return "MEMORY"; case VS_DIRECTORY: return "DIRECTORY";
  case VS_CONTAINER: return "CONTAINER"; case VS_ID: return "ID";
  case VS_CONFLICT: return "CONFLICT"; case VS_BUSY: return "BUSY";
  case VS_STORAGE: return "STORAGE"; case VS_CORRUPT: return "CORRUPT";
  case VS_WRITE_UNKNOWN: return "WRITE_UNKNOWN"; case VS_STOPPED: return "STOPPED";
  default: return "INTERNAL";
  }
}
