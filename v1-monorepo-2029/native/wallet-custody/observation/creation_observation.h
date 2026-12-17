#ifndef SUPERFAST_CREATION_OBSERVATION_H
#define SUPERFAST_CREATION_OBSERVATION_H
#include "recovery_payload.h"
#include <stdatomic.h>

enum { CO_RECORD_BYTES=177 };
typedef enum { CO_OK=0,CO_INPUT,CO_MEMORY,CO_POLICY,CO_BUSY,CO_CONFLICT,
  CO_INCOMPLETE,CO_CORRUPT,CO_IO,CO_WRITE_UNKNOWN,CO_ACK_REVOKED,CO_STOPPED,
  CO_KEYS_UNKNOWN,CO_ORPHANS,CO_USED,CO_RANDOM,CO_CANCELLED } co_code;
typedef enum { CO_NO_RECORD=0,CO_RECORDED,CO_PARTIAL,CO_BAD_RECORD,CO_RECORD_UNKNOWN } co_record_state;
typedef enum { CO_NO_CIPHER=0,CO_MATCH_UNAUTHENTICATED,CO_CIPHER_MISMATCH,CO_CIPHER_INVALID,CO_CIPHER_UNKNOWN } co_cipher_state;
typedef struct {
  uint8_t operation_id[16];uint64_t source_epoch;
  vault_metadata identity; /* nonce/length omitted from public responsibility. */
  unsigned purpose,stage,outcome; /* 1=create/2=import; KEY_INTENT=1/PUBLISH_INTENT=2/REPORTED=3; outcome0..4. */
} co_record;
typedef struct { int known_key_exists;uint64_t unowned_keys; } co_key_facts;
/* Trusted read-only platform inventory. NULL ID means no established record;
 * all wallet-custody aliases must then be reported as unattributed. No auth bool. */
typedef int (*co_key_inventory)(void*,const uint8_t *wallet_id_or_null,co_key_facts*);
typedef struct {
  co_record record;uint64_t revision;
  co_record_state responsibility;co_cipher_state ciphertext;
  int directory_present,record_present,pending_present,cipher_present,cipher_pending;
  int key_known,key_exists,guard_synchronized,full_ack_this_call,write_attempted;
  uint64_t unowned_keys,unowned_files;
  int needs_observation; /* Always true for any responsibility or orphan. */
  int authenticated,backup_confirmed,creation_complete,fresh,funds_authorized; /* always zero */
} co_view;
typedef struct co_claim co_claim;

/* Input is a pinned trusted app no_backup FD, not an external destination/path.
 * Fixed children only. Observation never creates/repairs a directory or changes
 * payloads/keys. Existing tj_load/vs_load synchronize their existing guard;
 * this is NOT a promise of zero write syscalls. Missing guards/pending block.
 * Cooperative writers never delete guards; malicious same-UID/root/rollback
 * interference is outside this local observation/freshness boundary. */
co_code co_observe(int no_backup_fd,co_key_inventory,void*,co_view*);
/* One fixed per-app slot, no clearing/resolution in this version. Existing slot,
 * even empty after interrupted bootstrap, blocks a new claim. Only this call's
 * complete synchronous responsibility ACK creates a live native ticket. */
co_code co_begin(int no_backup_fd,const vault_metadata*,unsigned purpose,uint64_t source_epoch,
  co_key_inventory,void*,const atomic_bool *cancelled,co_claim**,co_view*);
co_code co_enter_key(co_claim*); /* one local entry after KEY_INTENT ACK; not auth */
co_code co_publish_intent(co_claim*,uint64_t expected_revision,co_view*);
co_code co_enter_publish(co_claim*); /* one local entry after PUBLISH_INTENT ACK */
co_code co_report(co_claim*,uint64_t expected_revision,unsigned reported_outcome,co_view*);
void co_cancel(co_claim*); /* fast atomic revoke, never waits for IO */
/* All workers must have returned before destroy; raw C pointers never leave
 * trusted native ownership. No cloning/resume/adoption API. */
void co_destroy(co_claim*);
co_code co_decode_public(const uint8_t*,size_t,uint64_t revision,co_record*);
co_code co_encode_public(const co_record*,uint8_t out[CO_RECORD_BYTES]);
const char *co_code_name(co_code);
/* Independent existing-only Context resolver; caller closes returned FD.
 * Mirrors fixed noBackup/UID policy without nd_open's create behavior. */
int co_open_context_no_backup(const char *canonical_app_data_path);
#endif
