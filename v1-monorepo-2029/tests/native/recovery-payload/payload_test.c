#include "recovery_payload.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
typedef struct { uint32_t index; const uint8_t *entropy; size_t en; const uint8_t *passphrase; size_t pn; const uint8_t *payload; size_t length; } fixture;
#include "recovery_payload_vectors.h"
static unsigned assertions;
#define CHECK(x) do { assertions++; if (!(x)) { fprintf(stderr,"PAYLOAD_CHECK_LINE_%d\n",__LINE__); exit(1); } } while(0)
static void zero(const void *p,size_t n) { const uint8_t *b=p; size_t i; for(i=0;i<n;i++) CHECK(b[i]==0); }
static void refused(const uint8_t *b,size_t n,const vault_metadata *m,vr_code expected) {
  vr_material out; memset(&out,99,sizeof(out)); CHECK(vr_decode(b,n,m,&out)==expected); zero(&out,sizeof(out));
}
int main(void) {
  size_t i,n; vault_metadata metadata; vr_material material,decoded; vr_payload encoded;
  uint8_t changed[VR_MAX_PAYLOAD+1];
  memset(&metadata,0,sizeof(metadata)); vr_profile_digest(metadata.profile_digest);
  for(i=0;i<sizeof(fixtures)/sizeof(fixtures[0]);i++) {
    const fixture *f=fixtures+i; metadata.account_index=f->index;
    memset(&material,0,sizeof(material)); material.account_index=f->index;
    material.entropy_length=f->en; memcpy(material.entropy,f->entropy,f->en);
    material.passphrase_length=f->pn; memcpy(material.passphrase,f->passphrase,f->pn);
    CHECK(vr_encode(&material,&metadata,&encoded)==VR_OK); CHECK(encoded.length==f->length);
    CHECK(memcmp(encoded.bytes,f->payload,f->length)==0);
    CHECK(vr_decode(f->payload,f->length,&metadata,&decoded)==VR_OK);
    CHECK(memcmp(&material,&decoded,sizeof(material))==0);
    for(n=0;n<f->length;n++) { memset(&decoded,99,sizeof(decoded)); CHECK(vr_decode(f->payload,n,&metadata,&decoded)!=VR_OK); zero(&decoded,sizeof(decoded)); }
    memcpy(changed,f->payload,f->length); changed[f->length]=0;
    refused(changed,f->length+1,&metadata,f->length==VR_MAX_PAYLOAD?VR_LENGTH:VR_TRAILING);
    vr_clear(&material,sizeof(material)); zero(&material,sizeof(material));
    vr_clear(&decoded,sizeof(decoded)); zero(&decoded,sizeof(decoded));
    vr_clear(&encoded,sizeof(encoded)); zero(&encoded,sizeof(encoded));
  }
  metadata.account_index=0; memcpy(changed,fixtures[0].payload,fixtures[0].length);
  changed[0]^=1; refused(changed,fixtures[0].length,&metadata,VR_MAGIC); changed[0]^=1;
  changed[9]=1; refused(changed,fixtures[0].length,&metadata,VR_VERSION); changed[9]=0;
  changed[10]^=1; refused(changed,fixtures[0].length,&metadata,VR_PROFILE); changed[10]^=1;
  changed[42]=1; refused(changed,fixtures[0].length,&metadata,VR_INDEX); changed[42]=0;
  changed[46]=17; refused(changed,fixtures[0].length,&metadata,VR_ENTROPY); changed[46]=16;
  metadata.profile_digest[0]^=1; refused(changed,fixtures[0].length,&metadata,VR_PROFILE); metadata.profile_digest[0]^=1;
  metadata.account_index=UINT32_C(0x80000000); refused(changed,fixtures[0].length,&metadata,VR_INDEX); metadata.account_index=0;
  memset(&material,0,sizeof(material)); material.entropy_length=16;
  for(i=0;i<33;i++) {
    material.entropy_length=i; memset(&encoded,99,sizeof(encoded));
    if(i==16||i==20||i==24||i==28||i==32) CHECK(vr_encode(&material,&metadata,&encoded)==VR_OK);
    else { CHECK(vr_encode(&material,&metadata,&encoded)==VR_ENTROPY); zero(&encoded,sizeof(encoded)); }
  }
  material.entropy_length=16; material.account_index=1;
  CHECK(vr_encode(&material,&metadata,&encoded)==VR_INDEX); zero(&encoded,sizeof(encoded)); material.account_index=0;
  material.passphrase_length=1025; CHECK(vr_encode(&material,&metadata,&encoded)==VR_PASSPHRASE); zero(&encoded,sizeof(encoded));
  { static const uint8_t bad[][5]={{0},{0xc0,0x80},{0xed,0xa0,0x80},{0xf4,0x90,0x80,0x80},{0xe2,0x82},{0x80}};
    static const size_t lengths[]={1,2,3,4,2,1};
    for(i=0;i<sizeof(lengths)/sizeof(lengths[0]);i++) {
      material.passphrase_length=lengths[i]; memcpy(material.passphrase,bad[i],lengths[i]);
      CHECK(vr_encode(&material,&metadata,&encoded)==VR_PASSPHRASE); zero(&encoded,sizeof(encoded));
      memcpy(changed,fixtures[0].payload,fixtures[0].length); changed[63]=(uint8_t)lengths[i]; changed[64]=0;
      memcpy(changed+65,bad[i],lengths[i]); refused(changed,65+lengths[i],&metadata,VR_PASSPHRASE);
    }
  }
  CHECK(vr_decode(NULL,0,&metadata,&decoded)==VR_NULL); zero(&decoded,sizeof(decoded));
  CHECK(vr_encode(NULL,&metadata,&encoded)==VR_NULL); zero(&encoded,sizeof(encoded));
  CHECK(vr_decode(changed,VR_MAX_PAYLOAD+1,&metadata,&decoded)==VR_LENGTH); zero(&decoded,sizeof(decoded));
  printf("SUPERFAST_RECOVERY_PAYLOAD_RESULT:{\"fixtures\":7,\"assertions\":%u,\"uid\":%u,\"publicOnly\":true,\"fundsAuthorized\":false}\n",assertions,(unsigned)getuid());
  return 0;
}
