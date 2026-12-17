#define _GNU_SOURCE 1
#include "custody_host.h"
#include <errno.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>

enum { NH_PENDING_MAX = 8 };
typedef struct session {
  uint64_t id, deadline;
  atomic_bool cancelled;
  atomic_int stop_reason;
  int running;
  int kind; // 0 = old synchronous work, 1 = draft waiting nonce, 2 = bound draft.
  unsigned purpose,owner_phase; // 1=input,2=prepared,3=backup,4=challenge,5=review,6=armed.
  vr_payload *payload;
  vault_metadata metadata;
  nr_identity identity;
  uint8_t aad[VAULT_AAD_BYTES];
  struct session *next;
} session;
static pthread_mutex_t registry_lock = PTHREAD_MUTEX_INITIALIZER;
static session *registry;
static uint64_t next_id;
static unsigned pending;
static pthread_once_t timer_once=PTHREAD_ONCE_INIT;
static pthread_cond_t deadline_changed;
static atomic_bool timer_ready,timer_broken;

static void changed(void) {
  if(atomic_load_explicit(&timer_ready,memory_order_acquire))pthread_cond_signal(&deadline_changed);
}
static void revoke(session *s,nh_code reason) {
  int expected=NH_OK;
  (void)atomic_compare_exchange_strong_explicit(&s->stop_reason,&expected,reason,memory_order_acq_rel,memory_order_acquire);
  atomic_store_explicit(&s->cancelled,1,memory_order_release);
}

static nh_code check(const session *s) {
  uint64_t now;
  int reason=atomic_load_explicit(&s->stop_reason,memory_order_acquire);
  if(reason!=NH_OK)return (nh_code)reason;
  if (!nr_monotonic_ms(&now)) return NH_CLOCK;
  return now >= s->deadline ? NH_EXPIRED : NH_OK;
}
static void erase_session(session *s) {
  session **link = &registry;
  while (*link && *link != s) link = &(*link)->next;
  if (*link) { *link = s->next; --pending; }
  if(s->payload){vr_clear(s->payload,sizeof(*s->payload));free(s->payload);s->payload=NULL;}
  vr_clear(s, sizeof(*s)); free(s);
}
static void *reap_deadlines(void *unused) {
  (void)unused;
  pthread_mutex_lock(&registry_lock);
  for(;;) {
    uint64_t now=0,earliest=UINT64_MAX;
    int clock_ok=nr_monotonic_ms(&now);
    session *next;
    for(session *s=registry;s;s=next) {
      next=s->next;
      if(!clock_ok || now>=s->deadline) {
        if(s->running)revoke(s,clock_ok?NH_EXPIRED:NH_CLOCK);else erase_session(s);
      } else if(atomic_load_explicit(&s->stop_reason,memory_order_acquire)==NH_OK && s->deadline<earliest)earliest=s->deadline;
    }
    int result;
    if(earliest==UINT64_MAX)result=pthread_cond_wait(&deadline_changed,&registry_lock);
    else {
      struct timespec until={(time_t)(earliest/1000),(long)((earliest%1000)*1000000)};
      result=pthread_cond_timedwait(&deadline_changed,&registry_lock,&until);
    }
    if(result!=0 && result!=ETIMEDOUT) {
      atomic_store_explicit(&timer_broken,1,memory_order_release);
      for(session *s=registry;s;s=next){next=s->next;if(s->running)revoke(s,NH_CLOCK);else erase_session(s);}
      pthread_mutex_unlock(&registry_lock);return NULL;
    }
  }
}
static void start_reaper(void) {
  pthread_condattr_t condition;
  pthread_attr_t thread;
  pthread_t id;
  if(pthread_condattr_init(&condition)!=0)return;
  int ok=pthread_condattr_setclock(&condition,CLOCK_MONOTONIC)==0 && pthread_cond_init(&deadline_changed,&condition)==0;
  pthread_condattr_destroy(&condition);
  if(!ok || pthread_attr_init(&thread)!=0)return;
  ok=pthread_attr_setdetachstate(&thread,PTHREAD_CREATE_DETACHED)==0 && pthread_create(&id,&thread,reap_deadlines,NULL)==0;
  pthread_attr_destroy(&thread);
  if(ok)atomic_store_explicit(&timer_ready,1,memory_order_release);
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
  atomic_init(&s->stop_reason,NH_OK);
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
  changed();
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
  revoke(s,NH_CANCELLED);
  if (!s->running) erase_session(s);
  changed();
  pthread_mutex_unlock(&registry_lock);
  return NH_OK;
}
static nh_code acquire(uint64_t id, session **out) {
  session *s;
  *out = NULL;
  pthread_mutex_lock(&registry_lock);
  for (s = registry; s && s->id != id; s = s->next) { }
  if (!s) { pthread_mutex_unlock(&registry_lock); return NH_HANDLE; }
  if(s->kind!=0){pthread_mutex_unlock(&registry_lock);return NH_HANDLE;}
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
  changed();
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
static nh_code create_payload(session *s,vr_payload *payload,vault_metadata *metadata,nr_identity *identity) {
  vr_material material;uint8_t blind[32]={0};nh_code code;
  vr_clear(&material,sizeof(material));vr_clear(payload,sizeof(*payload));
  vr_clear(metadata,sizeof(*metadata));vr_clear(identity,sizeof(*identity));
  material.entropy_length=32;
  code=random_fill(s,material.entropy,32);if(code!=NH_OK)goto done;
  code=random_fill(s,blind,32);if(code!=NH_OK)goto done;
  code=random_fill(s,metadata->wallet_id,16);if(code!=NH_OK)goto done;
  unsigned any=0;for(size_t i=0;i<16;++i)any|=metadata->wallet_id[i];
  if(!any){code=NH_RANDOM;goto done;}
  nrf_code derived=nrf_derive_material(&material,(nrf_limits){1024,1024},blind,sizeof(blind),&s->cancelled,s->deadline,identity);
  if(derived!=NRF_OK){code=check(s);if(code==NH_OK)code=NH_DERIVE;goto done;}
  metadata->container_version=1;metadata->local_aead_suite=1;
  memcpy(metadata->profile_digest,identity->profile_digest,32);metadata->account_index=identity->account_index;
  memcpy(metadata->public_key,identity->public_key,65);memcpy(metadata->address,identity->address,20);
  code=vr_encode(&material,metadata,payload)==VR_OK?check(s):NH_PAYLOAD;
done:
  vr_clear(&material,sizeof(material));vr_clear(blind,sizeof(blind));
  if(code!=NH_OK){vr_clear(payload,sizeof(*payload));vr_clear(metadata,sizeof(*metadata));vr_clear(identity,sizeof(*identity));}
  return code;
}
nh_code nh_generate_cipher(uint64_t id, nh_seal seal, void *context,
                           vault_blob *out, nr_identity *public_identity) {
  session *s = NULL;
  vr_payload payload;
  vault_metadata metadata;
  vault_blob cipher;
  vault_record parsed;
  nr_identity identity;
  nh_code code;
  if (out) vr_clear(out, sizeof(*out));
  if (public_identity) vr_clear(public_identity, sizeof(*public_identity));
  vr_clear(&payload, sizeof(payload));
  vr_clear(&metadata, sizeof(metadata)); vr_clear(&cipher, sizeof(cipher));
  vr_clear(&parsed, sizeof(parsed)); vr_clear(&identity, sizeof(identity));
  code = acquire(id, &s); if (code != NH_OK) goto done;
  if (!out || !public_identity || !seal) { code = NH_INPUT; goto done; }
  code=create_payload(s,&payload,&metadata,&identity);if(code!=NH_OK)goto done;
  code = check(s); if (code != NH_OK) goto done;
  int authenticated = seal(context, &metadata, payload.bytes, payload.length, &cipher);
  code = check(s); if (code != NH_OK) goto done;
  if (!authenticated) { code = NH_AUTH; goto done; }
  if (vault_decode(cipher.bytes, cipher.length, vault_default_limits(), &parsed) != VAULT_OK ||
      memcmp(parsed.metadata.wallet_id, metadata.wallet_id, 16) != 0 ||
      !same_identity(&identity, &parsed.metadata)) { code = NH_CONTAINER; goto done; }
done:
  vr_clear(&payload, sizeof(payload));
  vr_clear(&metadata, sizeof(metadata)); vr_clear(&parsed, sizeof(parsed));
  code = finish(s, code, &identity, &cipher, public_identity, out);
  vr_clear(&identity, sizeof(identity)); vr_clear(&cipher, sizeof(cipher));
  return code;
}
nh_code nh_draft_prepare_existing(uint64_t id,nh_draft_info *out) {
  session *s=NULL;nh_code code;
  if(!out){(void)nh_cancel(id);return NH_INPUT;}
  vr_clear(out,sizeof(*out));
  pthread_once(&timer_once,start_reaper);
  if(!atomic_load_explicit(&timer_ready,memory_order_acquire)||atomic_load_explicit(&timer_broken,memory_order_acquire)){(void)nh_cancel(id);return NH_CLOCK;}
  code=acquire(id,&s);if(code!=NH_OK)goto done;
  pthread_mutex_lock(&registry_lock);s->kind=1;pthread_mutex_unlock(&registry_lock);
  s->payload=calloc(1,sizeof(*s->payload));if(!s->payload){code=NH_MEMORY;goto done;}
  code=create_payload(s,s->payload,&s->metadata,&s->identity);
done:
  pthread_mutex_lock(&registry_lock);
  if(s && code==NH_OK)code=check(s);
  if(s && code==NH_OK) {
    s->kind=1;s->running=0;
    if(s->purpose)s->owner_phase=2;
    out->id=s->id;memcpy(out->wallet_id,s->metadata.wallet_id,16);
    memcpy(&out->identity,&s->identity,sizeof(out->identity));out->payload_length=s->payload->length;
  } else if(s)erase_session(s);
  changed();pthread_mutex_unlock(&registry_lock);
  return code;
}
nh_code nh_draft_prepare(nh_draft_info *out){if(!out)return NH_INPUT;vr_clear(out,sizeof(*out));uint64_t id=0;nh_code code=nh_begin(&id);return code==NH_OK?nh_draft_prepare_existing(id,out):code;}
#ifdef NH_PUBLIC_TEST
nh_code nh_test_draft_prepare(uint64_t ttl,nh_draft_info *out) {
  if(!out)return NH_INPUT;vr_clear(out,sizeof(*out));if(!ttl || ttl>120000)return NH_INPUT;
  uint64_t id=0;nh_code code=begin_with_ttl(ttl,&id);return code==NH_OK?nh_draft_prepare_existing(id,out):code;
}
#endif
nh_code nh_draft_bind(uint64_t id,const uint8_t *nonce,size_t length,uint8_t aad[VAULT_AAD_BYTES]) {
  vault_blob preview;uint8_t dummy[VR_MAX_PAYLOAD+16]={0};session *s;nh_code code=NH_HANDLE;
  vr_clear(&preview,sizeof(preview));if(aad)vr_clear(aad,VAULT_AAD_BYTES);
  pthread_mutex_lock(&registry_lock);
  for(s=registry;s && s->id!=id;s=s->next){}
  if(!s)goto done;
  if(s->running){code=NH_BUSY;goto done;}
  if(s->kind!=1){code=NH_USED;goto done;}
  if(s->purpose && s->owner_phase!=6){code=NH_USED;goto reject;}
  code=check(s);if(code!=NH_OK)goto reject;
  if(!nonce||length!=12||!aad){code=NH_INPUT;goto reject;}
  memcpy(s->metadata.nonce,nonce,12);
  if(vault_encode(&s->metadata,dummy,s->payload->length+16,vault_default_limits(),&preview)!=VAULT_OK){code=NH_CONTAINER;goto reject;}
  memcpy(s->aad,preview.bytes,VAULT_AAD_BYTES);memcpy(aad,s->aad,VAULT_AAD_BYTES);s->kind=2;
  code=NH_OK;goto done;
reject:
  erase_session(s);
done:
  changed();pthread_mutex_unlock(&registry_lock);vr_clear(&preview,sizeof(preview));vr_clear(dummy,sizeof(dummy));return code;
}
nh_code nh_draft_publish(uint64_t id,int directory_fd,nh_seal seal,void *context,np_result *out) {
  session *s;vault_blob cipher;vs_result *stored=NULL;vault_store *store=NULL;
  np_outcome outcome=NP_NONE;nh_code code=NH_HANDLE;
  if(!out)return NH_INPUT;
  vr_clear(out,sizeof(*out));vr_clear(&cipher,sizeof(cipher));
  pthread_mutex_lock(&registry_lock);
  for(s=registry;s && s->id!=id;s=s->next){}
  if(!s){pthread_mutex_unlock(&registry_lock);return NH_HANDLE;}
  if(s->running){pthread_mutex_unlock(&registry_lock);return NH_BUSY;}
  if(s->kind!=2){if(s->kind==1){erase_session(s);changed();}pthread_mutex_unlock(&registry_lock);return NH_USED;}
  if(s->purpose && s->owner_phase!=6){erase_session(s);changed();pthread_mutex_unlock(&registry_lock);return NH_USED;}
  s->running=1;pthread_mutex_unlock(&registry_lock);
  code=check(s);if(code!=NH_OK)goto done;
  if(!seal){code=NH_INPUT;goto done;}
  if(vs_open(directory_fd,&store)!=VS_OK){code=NH_STORAGE;goto done;}
  stored=calloc(1,sizeof(*stored));if(!stored){code=NH_MEMORY;goto done;}
  int authenticated=seal(context,&s->metadata,s->payload->bytes,s->payload->length,&cipher);
  size_t expected_length=VAULT_AAD_BYTES+s->payload->length+16;
  vr_clear(s->payload,sizeof(*s->payload));free(s->payload);s->payload=NULL;
  code=check(s);if(code!=NH_OK)goto done;
  if(!authenticated){code=NH_AUTH;goto done;}
  if(cipher.length!=expected_length || memcmp(cipher.bytes,s->aad,VAULT_AAD_BYTES)!=0){code=NH_CONTAINER;goto done;}
  code=check(s);if(code!=NH_OK)goto done;
  // After this call starts, cancellation cannot promise that nothing reached disk.
  vs_code status=vs_create(store,s->metadata.wallet_id,cipher.bytes,cipher.length,stored);
  if(status==VS_CONFLICT){code=NH_CONFLICT;outcome=NP_CONFLICT;}
  else if(status==VS_BUSY){code=NH_BUSY;}
  else if(status!=VS_OK){code=NH_WRITE_UNKNOWN;outcome=NP_WRITE_UNKNOWN;}
  else {code=NH_OK;outcome=NP_DURABLE;}
done:
  if(stored){vr_clear(stored,sizeof(*stored));free(stored);}vs_close(store);vr_clear(&cipher,sizeof(cipher));
  pthread_mutex_lock(&registry_lock);
  if(outcome==NP_DURABLE) {
    nh_code control=check(s);
    if(control!=NH_OK){code=control;outcome=NP_DURABLE_REVOKED;}
  } else if(outcome==NP_NONE && code==NH_OK)code=check(s);
  out->outcome=outcome;
  if(outcome!=NP_NONE)memcpy(out->wallet_id,s->metadata.wallet_id,16);
  if(code==NH_OK && outcome==NP_DURABLE)memcpy(&out->identity,&s->identity,sizeof(out->identity));
  erase_session(s);changed();pthread_mutex_unlock(&registry_lock);
  return code;
}
nh_code nh_owner_begin(unsigned purpose,uint64_t *id) {
  if(!id)return NH_INPUT;*id=0;if(purpose!=1&&purpose!=2)return NH_INPUT;
  pthread_once(&timer_once,start_reaper);
  if(!atomic_load_explicit(&timer_ready,memory_order_acquire)||atomic_load_explicit(&timer_broken,memory_order_acquire))return NH_CLOCK;
  nh_code code=nh_begin(id);if(code!=NH_OK)return code;
  pthread_mutex_lock(&registry_lock);
  session *s=registry;while(s&&s->id!=*id)s=s->next;
  if(s){s->purpose=purpose;s->owner_phase=1;}else code=NH_HANDLE;
  pthread_mutex_unlock(&registry_lock);return code;
}
static nh_code owner_take(uint64_t id,unsigned phase,session **out) {
  *out=NULL;nh_code code=NH_HANDLE;pthread_mutex_lock(&registry_lock);
  session *s=registry;while(s&&s->id!=id)s=s->next;
  if(!s||!s->purpose)goto done;
  if(s->running){code=NH_BUSY;goto done;}
  code=check(s);if(code!=NH_OK){erase_session(s);goto done;}
  if(s->owner_phase!=phase){code=NH_USED;goto done;}
  s->running=1;*out=s;
done:
  changed();pthread_mutex_unlock(&registry_lock);return code;
}
nh_code nh_owner_check(uint64_t id) {
  nh_code code=NH_HANDLE;pthread_mutex_lock(&registry_lock);
  session *s=registry;while(s&&s->id!=id)s=s->next;
  if(s&&s->purpose){code=check(s);if(code!=NH_OK&&!s->running)erase_session(s);}
  changed();pthread_mutex_unlock(&registry_lock);return code;
}
nh_code nh_owner_generate(uint64_t id,nh_draft_info *out) {
  pthread_mutex_lock(&registry_lock);session *s=registry;while(s&&s->id!=id)s=s->next;
  int correct=s&&s->purpose==1&&s->owner_phase==1;
  pthread_mutex_unlock(&registry_lock);
  if(!correct){if(out)vr_clear(out,sizeof(*out));return NH_HANDLE;}
  return nh_draft_prepare_existing(id,out);
}
nh_code nh_owner_import(uint64_t id,const uint8_t *mnemonic,size_t ml,const uint8_t *passphrase,size_t pl,
    uint32_t index,nh_draft_info *out) {
  session *s=NULL;vr_material material;uint8_t blind[32]={0};nh_code code;
  vr_clear(&material,sizeof(material));if(!out){(void)nh_cancel(id);return NH_INPUT;}vr_clear(out,sizeof(*out));
  code=owner_take(id,1,&s);if(code!=NH_OK)goto done;
  if(s->purpose!=2){code=NH_INPUT;goto done;}
  nrf_code imported=nrf_import_material(mnemonic,ml,passphrase,pl,index,(nrf_limits){1024,1024},&s->cancelled,s->deadline,&material);
  if(imported!=NRF_OK){code=check(s);if(code==NH_OK)code=NH_PAYLOAD;goto done;}
  code=random_fill(s,blind,sizeof(blind));if(code!=NH_OK)goto done;
  code=random_fill(s,s->metadata.wallet_id,16);if(code!=NH_OK)goto done;
  unsigned any=0;for(size_t i=0;i<16;++i)any|=s->metadata.wallet_id[i];if(!any){code=NH_RANDOM;goto done;}
  if(nrf_derive_material(&material,(nrf_limits){1024,1024},blind,sizeof(blind),&s->cancelled,s->deadline,&s->identity)!=NRF_OK){code=check(s);if(code==NH_OK)code=NH_DERIVE;goto done;}
  s->metadata.container_version=1;s->metadata.local_aead_suite=1;
  memcpy(s->metadata.profile_digest,s->identity.profile_digest,32);s->metadata.account_index=s->identity.account_index;
  memcpy(s->metadata.public_key,s->identity.public_key,65);memcpy(s->metadata.address,s->identity.address,20);
  s->payload=calloc(1,sizeof(*s->payload));if(!s->payload){code=NH_MEMORY;goto done;}
  code=vr_encode(&material,&s->metadata,s->payload)==VR_OK?check(s):NH_PAYLOAD;
done:
  vr_clear(&material,sizeof(material));vr_clear(blind,sizeof(blind));
  pthread_mutex_lock(&registry_lock);
  if(s&&code==NH_OK)code=check(s);
  if(s&&code==NH_OK){s->kind=1;s->owner_phase=5;s->running=0;out->id=s->id;memcpy(out->wallet_id,s->metadata.wallet_id,16);out->identity=s->identity;out->payload_length=s->payload->length;}
  else if(s)erase_session(s);
  changed();pthread_mutex_unlock(&registry_lock);return code;
}
static nh_code with_owner_words(session *s,nrf_mnemonic_consumer consumer,void *context) {
  vr_material material;vr_clear(&material,sizeof(material));nh_code code=check(s);
  if(code!=NH_OK)goto done;
  if(!s->payload||vr_decode(s->payload->bytes,s->payload->length,&s->metadata,&material)!=VR_OK){code=NH_PAYLOAD;goto done;}
  if(nrf_with_mnemonic(&material,&s->cancelled,s->deadline,consumer,context)!=NRF_OK){code=check(s);if(code==NH_OK)code=NH_INPUT;}
done:
  vr_clear(&material,sizeof(material));return code;
}
nh_code nh_owner_show_backup(uint64_t id,nrf_mnemonic_consumer consumer,void *context) {
  session *s=NULL;nh_code code=owner_take(id,2,&s);
  if(code!=NH_OK)return code;
  code=consumer&&s->purpose==1?with_owner_words(s,consumer,context):NH_INPUT;
  pthread_mutex_lock(&registry_lock);if(code==NH_OK)code=check(s);
  if(code==NH_OK){s->owner_phase=3;s->running=0;}else erase_session(s);
  changed();pthread_mutex_unlock(&registry_lock);return code;
}
nh_code nh_owner_hide_backup(uint64_t id,unsigned positions[3]) {
  session *s=NULL;nh_code code=owner_take(id,3,&s);if(code!=NH_OK)return code;
  if(!positions)code=NH_INPUT;
  pthread_mutex_lock(&registry_lock);if(code==NH_OK)code=check(s);
  if(code==NH_OK){positions[0]=0;positions[1]=11;positions[2]=23;s->owner_phase=4;s->running=0;}else erase_session(s);
  changed();pthread_mutex_unlock(&registry_lock);return code;
}
typedef struct {const uint8_t *given;size_t length;} backup_check;
static int check_three_words(void *context,const uint8_t *words,size_t length) {
  backup_check *given=context;uint8_t expected[32]={0};size_t used=0,begin=0;unsigned word=0;int match=0;
  for(size_t i=0;i<=length;++i)if(i==length||words[i]==' '){
    if(word==0||word==11||word==23){size_t n=i-begin;if(used&&used<sizeof(expected))expected[used++]=' ';if(n>sizeof(expected)-used)goto done;memcpy(expected+used,words+begin,n);used+=n;}
    ++word;begin=i+1;
  }
  match=word==24&&given->given&&used==given->length&&memcmp(expected,given->given,used)==0;
done:
  vr_clear(expected,sizeof(expected));return match;
}
nh_code nh_owner_verify_backup(uint64_t id,const uint8_t *words,size_t length) {
  session *s=NULL;nh_code code=owner_take(id,4,&s);if(code!=NH_OK)return code;
  backup_check input={words,length};code=length<=32?with_owner_words(s,check_three_words,&input):NH_INPUT;
  pthread_mutex_lock(&registry_lock);if(code==NH_OK)code=check(s);
  if(code==NH_OK){s->owner_phase=5;s->running=0;}else erase_session(s);
  changed();pthread_mutex_unlock(&registry_lock);return code;
}
nh_code nh_owner_arm(uint64_t id) {
  session *s=NULL;nh_code code=owner_take(id,5,&s);if(code!=NH_OK)return code;
  pthread_mutex_lock(&registry_lock);code=check(s);
  if(code==NH_OK){s->owner_phase=6;s->running=0;}else erase_session(s);
  changed();pthread_mutex_unlock(&registry_lock);return code;
}
nh_code nh_owner_public_plan(uint64_t id,nh_draft_info *out) {
  if(!out)return NH_INPUT;vr_clear(out,sizeof(*out));
  nh_code code=NH_HANDLE;pthread_mutex_lock(&registry_lock);
  session *s=registry;while(s&&s->id!=id)s=s->next;
  if(s&&s->purpose){code=s->running?NH_BUSY:check(s);if(code==NH_OK&&s->owner_phase!=6)code=NH_USED;
    if(code==NH_OK){out->id=s->id;memcpy(out->wallet_id,s->metadata.wallet_id,16);out->identity=s->identity;out->payload_length=s->payload?s->payload->length:0;}}
  pthread_mutex_unlock(&registry_lock);return code;
}
#ifdef NH_PUBLIC_TEST
nh_code nh_test_owner_shorten(uint64_t id,uint64_t ttl) {
  uint64_t now;if(ttl>120000||!nr_monotonic_ms(&now))return NH_INPUT;
  nh_code code=NH_HANDLE;pthread_mutex_lock(&registry_lock);
  session *s=registry;while(s&&s->id!=id)s=s->next;
  if(s&&s->purpose&&now+ttl<s->deadline){s->deadline=now+ttl;changed();code=NH_OK;}
  pthread_mutex_unlock(&registry_lock);return code;
}
#endif
const char *nh_code_name(nh_code code) {
  switch(code) {
  case NH_OK:return "OK"; case NH_INPUT:return "INPUT"; case NH_MEMORY:return "MEMORY";
  case NH_HANDLES:return "HANDLES"; case NH_HANDLE:return "HANDLE"; case NH_BUSY:return "BUSY";
  case NH_CANCELLED:return "CANCELLED"; case NH_EXPIRED:return "EXPIRED"; case NH_CLOCK:return "CLOCK";
  case NH_RANDOM:return "RANDOM"; case NH_AUTH:return "AUTH"; case NH_CONTAINER:return "CONTAINER";
  case NH_PAYLOAD:return "PAYLOAD"; case NH_DERIVE:return "DERIVE"; case NH_IDENTITY:return "IDENTITY";
  case NH_USED:return "USED";case NH_CONFLICT:return "CONFLICT";
  case NH_WRITE_UNKNOWN:return "WRITE_UNKNOWN";case NH_STORAGE:return "STORAGE";
  default:return "INTERNAL";
  }
}
