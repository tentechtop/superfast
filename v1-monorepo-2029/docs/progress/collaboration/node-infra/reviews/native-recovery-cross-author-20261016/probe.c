#include "recovery_full.h"
#include <stdio.h>
#include <string.h>
#include "public_facts.h"
static int failures=0,tests=0;
static int zero(const void *p,size_t n){const unsigned char *b=p;size_t i;for(i=0;i<n;i++)if(b[i])return 0;return 1;}
static void expect(int yes,const char *name){tests++;if(!yes){failures++;printf("FAIL %s\n",name);}}
int main(void){
  static const unsigned char mnemonic[]="abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
  unsigned char blind[32],bad[1025];atomic_bool cancelled=ATOMIC_VAR_INIT(0);uint64_t now,deadline;nr_identity id;vr_material material;size_t i;
  nrf_limits limits={1024,1024};memset(blind,0x36,sizeof(blind));
  if(!nr_monotonic_ms(&now)||now>UINT64_MAX-60000)return 2;deadline=now+60000;
  for(i=0;i<sizeof(review_facts)/sizeof(review_facts[0]);i++){
    const review_fact *f=review_facts+i;nrf_code c=nrf_import_material(mnemonic,sizeof(mnemonic)-1,f->pass,f->pass_length,f->index,limits,&cancelled,deadline,&material);
    expect(c==NRF_OK&&material.entropy_length==16&&zero(material.entropy,32)&&material.passphrase_length==f->pass_length&&memcmp(material.passphrase,f->pass,f->pass_length)==0,"original material exact bytes");
    c=nrf_derive_material(&material,limits,blind,32,&cancelled,deadline,&id);
    expect(c==NRF_OK&&id.account_index==f->index&&memcmp(id.public_key,f->pub,65)==0&&memcmp(id.address,f->address,20)==0,f->name);
    vr_clear(&material,sizeof(material));
  }
  expect(nr_derive_public(review_facts[0].seed,64,13,blind,32,&cancelled,deadline,&id)==NR_OK&&memcmp(id.public_key,review_facts[0].pub,65)==0&&memcmp(id.address,review_facts[0].address,20)==0,"minimum seed exact child independent");
  /* Structural payload intentionally does not authenticate claimed identity. */
  {
    vault_metadata metadata;vr_payload payload;memset(&metadata,0,sizeof(metadata));vr_profile_digest(metadata.profile_digest);metadata.account_index=review_facts[0].index;memset(metadata.public_key,0x5a,65);memset(metadata.address,0xa5,20);
    expect(nrf_import_material(mnemonic,sizeof(mnemonic)-1,review_facts[0].pass,review_facts[0].pass_length,metadata.account_index,limits,&cancelled,deadline,&material)==NRF_OK&&vr_encode(&material,&metadata,&payload)==VR_OK,"public payload prepared");
    expect(nrf_derive_payload(payload.bytes,payload.length,&metadata,limits,blind,32,&cancelled,deadline,&id)==NRF_OK&&memcmp(id.public_key,review_facts[0].pub,65)==0&&memcmp(id.address,metadata.address,20)!=0,"plain payload is structure, no claimed identity authority");
    metadata.account_index++;memset(&id,0xa5,sizeof(id));expect(nrf_derive_payload(payload.bytes,payload.length,&metadata,limits,blind,32,&cancelled,deadline,&id)==NRF_PAYLOAD&&zero(&id,sizeof(id)),"payload exact index mismatch clears output");vr_clear(&payload,sizeof(payload));vr_clear(&material,sizeof(material));
  }
  {
    static const unsigned char invalid[][4]={{0xc0,0x80,0,0},{0xed,0xa0,0x80,0},{0xf4,0x90,0x80,0x80},{0xc2,0,0,0},{'a',0,'b',0}};static const size_t lengths[]={2,3,4,1,3};
    for(i=0;i<5;i++){memset(&material,0xa5,sizeof(material));expect(nrf_import_material(mnemonic,sizeof(mnemonic)-1,invalid[i],lengths[i],13,limits,&cancelled,deadline,&material)==NRF_TEXT_ENCODING&&zero(&material,sizeof(material)),"strict UTF8/NUL full clear");}
  }
  memset(bad,'a',sizeof(bad));memset(&id,0xa5,sizeof(id));expect(nrf_derive_mnemonic(mnemonic,sizeof(mnemonic)-1,bad,sizeof(bad),13,limits,blind,32,&cancelled,deadline,&id)==NRF_LIMIT_INPUT&&zero(&id,sizeof(id)),"precopy 1025 budget refusal");
  {static const unsigned char fdfa[]={0xef,0xb7,0xba};nrf_limits tight={1024,3};memset(&material,0xa5,sizeof(material));expect(nrf_import_material(mnemonic,sizeof(mnemonic)-1,fdfa,3,13,tight,&cancelled,deadline,&material)==NRF_LIMIT_NORMALIZED&&zero(&material,sizeof(material)),"compat expansion preflight refusal");}
  {static const unsigned char badsum[]="abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon";memset(&material,0xa5,sizeof(material));expect(nrf_import_material(badsum,sizeof(badsum)-1,NULL,0,13,limits,&cancelled,deadline,&material)==NRF_MNEMONIC_CHECKSUM&&zero(&material,sizeof(material)),"checksum refusal clears material");}
  memset(&id,0xa5,sizeof(id));expect(nrf_derive_mnemonic(mnemonic,sizeof(mnemonic)-1,NULL,0,UINT32_C(0x80000000),limits,blind,32,&cancelled,deadline,&id)==NRF_INDEX&&zero(&id,sizeof(id)),"hardened final index rejected, no skip");
  memset(&id,0xa5,sizeof(id));expect(nr_derive_public(review_facts[0].seed,63,13,blind,32,&cancelled,deadline,&id)==NR_LENGTH&&zero(&id,sizeof(id)),"minimum exact seed length");
  atomic_store(&cancelled,1);memset(&id,0xa5,sizeof(id));expect(nrf_derive_mnemonic(mnemonic,sizeof(mnemonic)-1,NULL,0,13,limits,blind,32,&cancelled,deadline,&id)==NRF_CANCELLED&&zero(&id,sizeof(id)),"native atomic cancellation refusal");
  atomic_store(&cancelled,0);memset(&id,0xa5,sizeof(id));expect(nrf_derive_mnemonic(mnemonic,sizeof(mnemonic)-1,NULL,0,13,limits,blind,32,&cancelled,0,&id)==NRF_EXPIRED&&zero(&id,sizeof(id)),"same monotonic deadline refusal");
  vr_clear(&id,sizeof(id));vr_clear(blind,sizeof(blind));vr_clear(bad,sizeof(bad));
  printf("REVIEW_PROBE cases=%d failures=%d public_only=1 production_archive=1\n",tests,failures);return failures?1:0;
}
