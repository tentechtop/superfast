#define _GNU_SOURCE 1
#include "custody_host.h"
#include <errno.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <unistd.h>

enum { NH_PENDING_MAX = 8 };
typedef struct session {
  uint64_t id, deadline;
  atomic_bool cancelled;
  int running;
  struct session *next;
} session;
static pthread_mutex_t registry_lock = PTHREAD_MUTEX_INITIALIZER;
static session *registry;
static uint64_t next_id;
static unsigned pending;

static nh_code check(const session *s) {
  uint64_t now;
  if (atomic_load_explicit(&s->cancelled, memory_order_acquire)) return NH_CANCELLED;
  if (!nr_monotonic_ms(&now)) return NH_CLOCK;
  return now >= s->deadline ? NH_EXPIRED : NH_OK;
}
static void erase_session(session *s) {
  session **link = &registry;
  while (*link && *link != s) link = &(*link)->next;
  if (*link) { *link = s->next; --pending; }
  vr_clear(s, sizeof(*s)); free(s);
}
static nh_code begin_with_ttl(uint64_t ttl, uint64_t *id) {
  uint64_t now;
  session *s, *next;
  if (!id) return NH_INPUT;
  *id = 0;
  if (!nr_monotonic_ms(&now) || now > UINT64_MAX - ttl) return NH_CLOCK;
  s = calloc(1, sizeof(*s));
  if (!s) return NH_MEMORY;
  atomic_init(&s->cancelled, 0);
  pthread_mutex_lock(&registry_lock);
  for (session *old = registry; old; old = next) {
    next = old->next;
    if (!old->running && now >= old->deadline) erase_session(old);
  }
  if (pending >= NH_PENDING_MAX || next_id >= INT64_MAX) {
    pthread_mutex_unlock(&registry_lock); vr_clear(s, sizeof(*s)); free(s); return NH_HANDLES;
  }
  s->id = ++next_id; s->deadline = now + ttl;
  s->next = registry; registry = s; ++pending; *id = s->id;
  pthread_mutex_unlock(&registry_lock);
  return NH_OK;
}
nh_code nh_begin(uint64_t *id) { return begin_with_ttl(120000, id); }
#ifdef NH_PUBLIC_TEST
nh_code nh_test_begin(uint64_t ttl, uint64_t *id) {
  if (!ttl || ttl > 120000) return NH_INPUT;
  return begin_with_ttl(ttl, id);
}
#endif
nh_code nh_cancel(uint64_t id) {
  session *s;
  pthread_mutex_lock(&registry_lock);
  for (s = registry; s && s->id != id; s = s->next) { }
  if (!s) { pthread_mutex_unlock(&registry_lock); return NH_HANDLE; }
  atomic_store_explicit(&s->cancelled, 1, memory_order_release);
  if (!s->running) erase_session(s);
  pthread_mutex_unlock(&registry_lock);
  return NH_OK;
}
static nh_code acquire(uint64_t id, session **out) {
  session *s;
  *out = NULL;
  pthread_mutex_lock(&registry_lock);
  for (s = registry; s && s->id != id; s = s->next) { }
  if (!s) { pthread_mutex_unlock(&registry_lock); return NH_HANDLE; }
  if (s->running) { pthread_mutex_unlock(&registry_lock); return NH_BUSY; }
  s->running = 1; *out = s;
  pthread_mutex_unlock(&registry_lock);
  return check(s);
}
static nh_code finish(session *s, nh_code code, const nr_identity *identity,
                      const vault_blob *blob, nr_identity *out, vault_blob *cipher_out) {
  if (!s) return code;
  pthread_mutex_lock(&registry_lock);
  if (code == NH_OK) code = check(s);
  // Cancellation/publication linearize under the same native registry lock.
  if (code == NH_OK) {
    memcpy(out, identity, sizeof(*out));
    if (cipher_out) memcpy(cipher_out, blob, sizeof(*cipher_out));
  }
  erase_session(s);
  pthread_mutex_unlock(&registry_lock);
  return code;
}
static nh_code random_fill(session *s, uint8_t *out, size_t length) {
  size_t offset = 0;
  nh_code code;
  while (offset < length) {
    long count;
    code = check(s); if (code != NH_OK) goto failure;
    // Syscall avoids a newer Bionic getrandom symbol on API24. Fail closed on
    // unsupported/uninitialized entropy; no path, seed or weak RNG fallback.
    count = syscall(__NR_getrandom, out + offset, length - offset, 1U);
    if (count < 0 && errno == EINTR) continue;
    if (count <= 0 || (size_t)count > length - offset) { code = NH_RANDOM; goto failure; }
    offset += (size_t)count;
  }
  code = check(s); if (code == NH_OK) return code;
failure:
  vr_clear(out, length); return code;
}
static int same_identity(const nr_identity *id, const vault_metadata *m) {
  return id->account_index == m->account_index &&
    memcmp(id->profile_digest, m->profile_digest, 32) == 0 &&
    memcmp(id->public_key, m->public_key, 65) == 0 && memcmp(id->address, m->address, 20) == 0;
}
nh_code nh_verify_cipher(uint64_t id, const uint8_t wallet_id[16],
                         const uint8_t *blob, size_t length,
                         nh_unseal unseal, void *context, nr_identity *out) {
  session *s = NULL;
  vault_blob owned;
  vault_record record;
  nr_identity identity;
  uint8_t expected[16] = {0}, plaintext[VR_MAX_PAYLOAD] = {0}, blind[32] = {0};
  size_t plain_length = 0;
  nh_code code;
  if (!out) return NH_INPUT;
  vr_clear(out, sizeof(*out)); vr_clear(&owned, sizeof(owned));
  vr_clear(&record, sizeof(record)); vr_clear(&identity, sizeof(identity));
  code = acquire(id, &s); if (code != NH_OK) goto done;
  if (!wallet_id || !blob || !unseal || length > sizeof(owned.bytes)) { code = NH_INPUT; goto done; }
  memcpy(expected, wallet_id, 16); memcpy(owned.bytes, blob, length); owned.length = length;
  if (vault_decode(owned.bytes, owned.length, vault_default_limits(), &record) != VAULT_OK ||
      memcmp(expected, record.metadata.wallet_id, 16) != 0) { code = NH_CONTAINER; goto done; }
  code = check(s); if (code != NH_OK) goto done;
  int authenticated = unseal(context, &record, plaintext, sizeof(plaintext), &plain_length);
  code = check(s); if (code != NH_OK) goto done;
  if (!authenticated) { code = NH_AUTH; goto done; }
  if (!plain_length || plain_length > sizeof(plaintext)) { code = NH_PAYLOAD; goto done; }
  code = random_fill(s, blind, sizeof(blind)); if (code != NH_OK) goto done;
  nrf_code derived = nrf_derive_payload(plaintext, plain_length, &record.metadata,
    (nrf_limits){1024,1024}, blind, sizeof(blind), &s->cancelled, s->deadline, &identity);
  if (derived != NRF_OK) {
    code = check(s); if (code == NH_OK) code = derived == NRF_PAYLOAD ? NH_PAYLOAD : NH_DERIVE;
    goto done;
  }
  if (!same_identity(&identity, &record.metadata)) { code = NH_IDENTITY; goto done; }
  code = check(s);
done:
  // Even provider failure/exception paths clear the entire potential plaintext.
  vr_clear(plaintext, sizeof(plaintext)); vr_clear(blind, sizeof(blind));
  vr_clear(&record, sizeof(record)); vr_clear(&owned, sizeof(owned)); vr_clear(expected, sizeof(expected));
  code = finish(s, code, &identity, NULL, out, NULL);
  vr_clear(&identity, sizeof(identity));
  return code;
}
nh_code nh_generate_cipher(uint64_t id, nh_seal seal, void *context,
                           vault_blob *out, nr_identity *public_identity) {
  session *s = NULL;
  vr_material material;
  vr_payload payload;
  vault_metadata metadata;
  vault_blob cipher;
  vault_record parsed;
  nr_identity identity;
  uint8_t blind[32] = {0};
  nh_code code;
  if (out) vr_clear(out, sizeof(*out));
  if (public_identity) vr_clear(public_identity, sizeof(*public_identity));
  vr_clear(&material, sizeof(material)); vr_clear(&payload, sizeof(payload));
  vr_clear(&metadata, sizeof(metadata)); vr_clear(&cipher, sizeof(cipher));
  vr_clear(&parsed, sizeof(parsed)); vr_clear(&identity, sizeof(identity));
  code = acquire(id, &s); if (code != NH_OK) goto done;
  if (!out || !public_identity || !seal) { code = NH_INPUT; goto done; }
  material.entropy_length = 32;
  code = random_fill(s, material.entropy, 32); if (code != NH_OK) goto done;
  code = random_fill(s, blind, 32); if (code != NH_OK) goto done;
  code = random_fill(s, metadata.wallet_id, 16); if (code != NH_OK) goto done;
  unsigned any = 0; for (size_t i = 0; i < 16; ++i) any |= metadata.wallet_id[i];
  if (!any) { code = NH_RANDOM; goto done; }
  nrf_code derived = nrf_derive_material(&material, (nrf_limits){1024,1024},
    blind, sizeof(blind), &s->cancelled, s->deadline, &identity);
  if (derived != NRF_OK) { code = check(s); if (code == NH_OK) code = NH_DERIVE; goto done; }
  metadata.container_version = 1; metadata.local_aead_suite = 1;
  memcpy(metadata.profile_digest, identity.profile_digest, 32);
  metadata.account_index = identity.account_index;
  memcpy(metadata.public_key, identity.public_key, 65); memcpy(metadata.address, identity.address, 20);
  if (vr_encode(&material, &metadata, &payload) != VR_OK) { code = NH_PAYLOAD; goto done; }
  code = check(s); if (code != NH_OK) goto done;
  int authenticated = seal(context, &metadata, payload.bytes, payload.length, &cipher);
  code = check(s); if (code != NH_OK) goto done;
  if (!authenticated) { code = NH_AUTH; goto done; }
  if (vault_decode(cipher.bytes, cipher.length, vault_default_limits(), &parsed) != VAULT_OK ||
      memcmp(parsed.metadata.wallet_id, metadata.wallet_id, 16) != 0 ||
      !same_identity(&identity, &parsed.metadata)) { code = NH_CONTAINER; goto done; }
done:
  vr_clear(&material, sizeof(material)); vr_clear(&payload, sizeof(payload));
  vr_clear(&metadata, sizeof(metadata)); vr_clear(blind, sizeof(blind)); vr_clear(&parsed, sizeof(parsed));
  code = finish(s, code, &identity, &cipher, public_identity, out);
  vr_clear(&identity, sizeof(identity)); vr_clear(&cipher, sizeof(cipher));
  return code;
}
const char *nh_code_name(nh_code code) {
  switch(code) {
  case NH_OK:return "OK"; case NH_INPUT:return "INPUT"; case NH_MEMORY:return "MEMORY";
  case NH_HANDLES:return "HANDLES"; case NH_HANDLE:return "HANDLE"; case NH_BUSY:return "BUSY";
  case NH_CANCELLED:return "CANCELLED"; case NH_EXPIRED:return "EXPIRED"; case NH_CLOCK:return "CLOCK";
  case NH_RANDOM:return "RANDOM"; case NH_AUTH:return "AUTH"; case NH_CONTAINER:return "CONTAINER";
  case NH_PAYLOAD:return "PAYLOAD"; case NH_DERIVE:return "DERIVE"; case NH_IDENTITY:return "IDENTITY";
  default:return "INTERNAL";
  }
}
