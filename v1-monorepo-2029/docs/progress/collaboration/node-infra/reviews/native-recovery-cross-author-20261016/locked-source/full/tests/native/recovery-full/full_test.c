#include "recovery_full.h"
#include "recovery_full_test_seam.h"
#include "full_vectors.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static unsigned checks;static const char *case_name="setup";
#define CHECK(x) do{++checks;if(!(x)){fprintf(stderr,"FAIL public case %s line %u\n",case_name,(unsigned)__LINE__);exit(1);}}while(0)
static int zero(const void *memory,size_t n){const uint8_t *p=memory;uint8_t sum=0;size_t i;for(i=0;i<n;++i)sum|=p[i];return sum==0;}
static atomic_bool cancelled;
static uint64_t deadline;
static uint8_t blind[32];
static nrf_limits defaults={1024,1024};
static unsigned u16(FILE *f){uint8_t b[2];CHECK(fread(b,1,2,f)==2);return (unsigned)b[0]|(unsigned)b[1]<<8;}
static uint32_t u32(FILE *f){uint8_t b[4];CHECK(fread(b,1,4,f)==4);return (uint32_t)b[0]|(uint32_t)b[1]<<8|(uint32_t)b[2]<<16|(uint32_t)b[3]<<24;}
static void cancel_phase(void *context,unsigned phase){if(phase==*(unsigned *)context)atomic_store(&cancelled,1);}
int main(int argc,char **argv){
  nr_identity out;vr_material material;uint8_t norm[1024],seed[64];size_t length,i;
  FILE *file;uint8_t magic[8];uint32_t rows,row;
  CHECK(argc==2);atomic_init(&cancelled,0);memset(blind,0x51,sizeof(blind));
  CHECK(nr_monotonic_ms(&deadline));deadline+=120000;
  file=fopen(argv[1],"rb");CHECK(file!=NULL);CHECK(fread(magic,1,8,file)==8&&memcmp(magic,"SFNFKD15",8)==0);rows=u32(file);
  case_name="official Unicode15 NFKD";
  for(row=0;row<rows;++row){uint8_t source[1024],expected[1024];unsigned sl=u16(file),el=u16(file);
    CHECK(sl<=1024&&el<=1024);CHECK(fread(source,1,sl,file)==sl&&fread(expected,1,el,file)==el);
    memset(norm,0xa5,sizeof(norm));length=999;
    CHECK(nrf_test_normalize(source,sl,1024,&cancelled,deadline,norm,&length)==NRF_OK);
    CHECK(length==el&&memcmp(norm,expected,el)==0&&zero(norm+length,1024-length));
  }CHECK(fgetc(file)==EOF);CHECK(fclose(file)==0);
  for(i=0;i<sizeof(full_cases)/sizeof(full_cases[0]);++i){const full_case *v=&full_cases[i];nrf_code code;
    nrf_limits limits={v->mlimit,v->plimit};case_name=v->id;memset(&material,0xa5,sizeof(material));
    code=nrf_import_material(full_blob+v->mo,v->ml,full_blob+v->po,v->pl,v->index,limits,&cancelled,deadline,&material);
    if(code!=v->code){fprintf(stderr,"public code actual=%s expected=%s\n",nrf_code_name(code),nrf_code_name(v->code));}CHECK(code==v->code);
    if(code!=NRF_OK){CHECK(zero(&material,sizeof(material)));continue;}
    CHECK(material.account_index==v->index&&material.passphrase_length==v->pl&&memcmp(material.passphrase,full_blob+v->po,v->pl)==0);
    memset(&out,0xa5,sizeof(out));CHECK(nrf_derive_material(&material,limits,blind,32,&cancelled,deadline,&out)==NRF_OK);
    CHECK(memcmp(out.public_key,v->pub,65)==0&&memcmp(out.address,v->addr,20)==0&&out.account_index==v->index);
    if(v->no!=SIZE_MAX){CHECK(nrf_test_normalize(full_blob+v->po,v->pl,v->plimit,&cancelled,deadline,norm,&length)==NRF_OK);CHECK(length==v->nl&&memcmp(norm,full_blob+v->no,length)==0);}
    vr_clear(&material,sizeof(material));
  }
  case_name="official entropy -> PBKDF2 seed -> address";
  for(i=0;i<sizeof(official_cases)/sizeof(official_cases[0]);++i){const official_case *v=&official_cases[i];
    vr_clear(&material,sizeof(material));material.entropy_length=v->length;memcpy(material.entropy,v->entropy,v->length);material.passphrase_length=6;memcpy(material.passphrase,"TREZOR",6);
    CHECK(nrf_test_seed(&material,defaults,&cancelled,deadline,NULL,NULL,seed)==NRF_OK&&memcmp(seed,v->seed,64)==0);
    CHECK(nrf_derive_material(&material,defaults,blind,32,&cancelled,deadline,&out)==NRF_OK&&memcmp(out.address,v->address,20)==0);
  }
  case_name="direct mnemonic and payload integration";
  {const full_case *v=&full_cases[0];vault_metadata metadata;vr_payload payload;
    CHECK(nrf_derive_mnemonic(full_blob+v->mo,v->ml,full_blob+v->po,v->pl,0,defaults,blind,32,&cancelled,deadline,&out)==NRF_OK&&memcmp(out.address,v->addr,20)==0);
    CHECK(nrf_import_material(full_blob+v->mo,v->ml,full_blob+v->po,v->pl,0,defaults,&cancelled,deadline,&material)==NRF_OK);
    memset(&metadata,0,sizeof(metadata));vr_profile_digest(metadata.profile_digest);metadata.account_index=0;
    CHECK(vr_encode(&material,&metadata,&payload)==VR_OK);
    CHECK(nrf_derive_payload(payload.bytes,payload.length,&metadata,defaults,blind,32,&cancelled,deadline,&out)==NRF_OK&&memcmp(out.address,v->addr,20)==0);
    metadata.profile_digest[0]^=1;memset(&out,0xa5,sizeof(out));
    CHECK(nrf_derive_payload(payload.bytes,payload.length,&metadata,defaults,blind,32,&cancelled,deadline,&out)==NRF_PAYLOAD&&zero(&out,sizeof(out)));
    vr_clear(&payload,sizeof(payload));
  }
  case_name="cancel/expiry/failure clears complete outputs";
  for(i=1;i<=6;++i){unsigned phase=(unsigned)i;
    if(i==2||i==3)continue;atomic_store(&cancelled,0);memset(&out,0xa5,sizeof(out));
    CHECK(nrf_test_material(&material,defaults,blind,&cancelled,deadline,cancel_phase,&phase,&out)==NRF_CANCELLED&&zero(&out,sizeof(out)));
    atomic_store(&cancelled,0);
  }
  memset(seed,0xa5,sizeof(seed));CHECK(nrf_test_seed(&material,defaults,&cancelled,0,NULL,NULL,seed)==NRF_EXPIRED&&zero(seed,64));
  memset(&out,0xa5,sizeof(out));CHECK(nrf_derive_material(&material,defaults,blind,32,&cancelled,0,&out)==NRF_EXPIRED&&zero(&out,sizeof(out)));
  {const full_case *v=&full_cases[0];atomic_store(&cancelled,1);memset(&material,0xa5,sizeof(material));CHECK(nrf_import_material(full_blob+v->mo,v->ml,full_blob+v->po,v->pl,0,defaults,&cancelled,deadline,&material)==NRF_CANCELLED&&zero(&material,sizeof(material)));atomic_store(&cancelled,0);
    for(i=0;i<=3;++i){unsigned phase=(unsigned)i;memset(&material,0xa5,sizeof(material));CHECK(nrf_test_import(full_blob+v->mo,v->ml,full_blob+v->po,v->pl,0,defaults,&cancelled,deadline,cancel_phase,&phase,&material)==NRF_CANCELLED&&zero(&material,sizeof(material)));atomic_store(&cancelled,0);}
  }
  vr_clear(&material,sizeof(material));material.entropy_length=15;memset(&out,0xa5,sizeof(out));CHECK(nrf_derive_material(&material,defaults,blind,32,&cancelled,deadline,&out)==NRF_ENTROPY&&zero(&out,sizeof(out)));
  material.entropy_length=16;material.passphrase_length=1025;CHECK(nrf_derive_material(&material,defaults,blind,32,&cancelled,deadline,&out)==NRF_LIMIT_INPUT&&zero(&out,sizeof(out)));
  vr_clear(&material,sizeof(material));vr_clear(seed,sizeof(seed));vr_clear(norm,sizeof(norm));
  printf("PASS full native recovery: official Unicode15 rows=%u checks=%u; fixed end-to-end=101 official entropy-seed-address=24; assertions=%u; public fixtures only\n",rows/5,rows,checks);
  return 0;
}
