#include "custody_host.h"
#include <stdio.h>
#include <string.h>
int public_seal(void*,const vault_metadata*,const uint8_t*,size_t,vault_blob*);
int public_unseal(void*,const vault_record*,uint8_t*,size_t,size_t*);
int main(void) {
  nh_draft_info draft;uint64_t id=0;vault_blob blob;vault_record record;nr_identity created,opened;
  // The old synchronous entry shares the refactored generator/registry. Check
  // that changed path once after the new asynchronous deadline worker exists.
  if(nh_draft_prepare(&draft)!=NH_OK || nh_cancel(draft.id)!=NH_OK || nh_begin(&id)!=NH_OK)return 1;
  if(nh_generate_cipher(id,public_seal,NULL,&blob,&created)!=NH_OK)return 2;
  if(vault_decode(blob.bytes,blob.length,vault_default_limits(),&record)!=VAULT_OK)return 3;
  if(nh_begin(&id)!=NH_OK || nh_verify_cipher(id,record.metadata.wallet_id,blob.bytes,blob.length,public_unseal,NULL,&opened)!=NH_OK)return 4;
  if(memcmp(&created,&opened,sizeof(created))!=0)return 5;
  vr_clear(&blob,sizeof(blob));vr_clear(&record,sizeof(record));vr_clear(&created,sizeof(created));vr_clear(&opened,sizeof(opened));
  puts("PASS changed synchronous-host compatibility: one production-archive composition after async registry; ephemeral test material only");
  return 0;
}
