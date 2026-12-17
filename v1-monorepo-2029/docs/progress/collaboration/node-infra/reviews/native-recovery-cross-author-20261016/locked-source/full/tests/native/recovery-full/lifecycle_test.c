#include "recovery_full.h"
#include "recovery_full_test_seam.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static unsigned checks;
#define CHECK(x) do{++checks;if(!(x)){fprintf(stderr,"FAIL public lifecycle line %u\n",(unsigned)__LINE__);exit(1);}}while(0)
static int zero(const void *memory,size_t length){const uint8_t *p=memory;uint8_t bits=0;size_t i;for(i=0;i<length;++i)bits|=p[i];return bits==0;}
typedef struct {unsigned phase;uint64_t deadline;void *output;size_t length;int observed;} expiry;
static void expire(void *context,unsigned phase){expiry *e=context;uint64_t now;
  if(phase!=e->phase)return;
  CHECK(!zero(e->output,e->length));e->observed=1;
  do {CHECK(nr_monotonic_ms(&now));}while(now<e->deadline);
}
int main(void){
  vr_material m;uint8_t seed[64],blind[32];nr_identity identity;atomic_bool cancelled;
  nrf_limits limits={1024,1024};expiry e;
  memset(&m,0,sizeof(m));m.entropy_length=16;m.passphrase_length=6;memcpy(m.passphrase,"TREZOR",6);
  memset(blind,0x61,sizeof(blind));atomic_init(&cancelled,0);
  {uint8_t expanded[360],normalized[1024];size_t i,length=999;uint64_t bound;
    for(i=0;i<120;++i){expanded[i*3]=0xef;expanded[i*3+1]=0xb7;expanded[i*3+2]=0xba;}
    CHECK(nr_monotonic_ms(&bound));bound+=1000;memset(normalized,0xa5,sizeof(normalized));
    CHECK(nrf_test_normalize(expanded,sizeof(expanded),1024,&cancelled,bound,normalized,&length)==NRF_LIMIT_NORMALIZED);
    CHECK(length==0&&zero(normalized,sizeof(normalized)));
  }
  memset(&e,0,sizeof(e));CHECK(nr_monotonic_ms(&e.deadline));e.deadline+=100;
  e.phase=5;e.output=seed;e.length=sizeof(seed);memset(seed,0xa5,sizeof(seed));
  CHECK(nrf_test_seed(&m,limits,&cancelled,e.deadline,expire,&e,seed)==NRF_EXPIRED);
  CHECK(e.observed && zero(seed,sizeof(seed)));
  CHECK(nr_monotonic_ms(&e.deadline));e.deadline+=100;
  e.phase=6;e.output=&identity;e.length=sizeof(identity);e.observed=0;memset(&identity,0xa5,sizeof(identity));
  CHECK(nrf_test_material(&m,limits,blind,&cancelled,e.deadline,expire,&e,&identity)==NRF_EXPIRED);
  CHECK(e.observed && zero(&identity,sizeof(identity)));
  vr_clear(&m,sizeof(m));vr_clear(seed,sizeof(seed));
  printf("PASS public post-KDF and post-derivation expiry: complete outputs observed before deadline rejection and zeroed after; clock loop checks=%u\n",checks);
  return 0;
}
