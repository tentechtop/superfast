#include "recovery_provider.h"
#include "recovery_provider_test_seam.h"
#include "nr_vectors.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static unsigned checks;
#define CHECK(x) do { ++checks; if (!(x)) { fprintf(stderr,"FAIL public check %u line %u\n", checks, (unsigned)__LINE__); exit(1); } } while(0)
static atomic_bool cancelled;
static uint8_t blind[32];
static uint64_t deadline;
static void zeros(const nr_identity *identity) {
  const uint8_t *p = (const uint8_t *)identity;
  size_t i;
  for (i=0;i<sizeof(*identity);++i) CHECK(p[i]==0);
}
typedef struct { nr_seam_vector vector; unsigned call, fail_call, cancel_call; } seam;
static int mac(void *opaque, const uint8_t *key, size_t key_length,
                const uint8_t *message, size_t length, uint8_t out[64]) {
  seam *s = opaque;
  unsigned call = s->call++;
  CHECK(call < 6);
  if (call == 0) {
    CHECK(key_length == 12 && memcmp(key,"Bitcoin seed",12)==0);
    CHECK(length == 64 && memcmp(message,nr_vectors[0].seed,64)==0);
  } else {
    CHECK(key_length==32 && memcmp(key,s->vector.outputs[call-1]+32,32)==0);
    CHECK(length==37 && memcmp(message,s->vector.messages[call-1],37)==0);
  }
  if (call == s->fail_call) return 0;
  memcpy(out,s->vector.outputs[call],64);
  if (call == s->cancel_call) atomic_store(&cancelled,1);
  return 1;
}
static seam initial(unsigned index) {
  seam s;
  memset(&s,0,sizeof(s));
  s.vector=nr_seams[index]; s.fail_call=99; s.cancel_call=99;
  return s;
}
static nr_code run_seam(seam *s, nr_identity *out) {
  memset(out,0xa5,sizeof(*out));
  return nr_test_derive(nr_vectors[0].seed,UINT32_C(2147483647),blind,&cancelled,deadline,out,mac,s);
}
int main(void) {
  size_t i;
  unsigned position;
  nr_identity out;
  atomic_init(&cancelled,0);
  memset(blind,0x42,sizeof(blind)); /* Public fixture only, never a real-key RNG. */
  CHECK(nr_monotonic_ms(&deadline)); deadline+=60000;
  for(i=0;i<sizeof(nr_vectors)/sizeof(nr_vectors[0]);++i) {
    const nr_vector *v=&nr_vectors[i];
    memset(&out,0xa5,sizeof(out));
    CHECK(nr_derive_public(v->seed,64,v->index,blind,32,&cancelled,deadline,&out)==NR_OK);
    CHECK(out.account_index==v->index && memcmp(out.profile_digest,expected_profile,32)==0);
    CHECK(memcmp(out.public_key,v->pub,65)==0 && memcmp(out.address,v->address,20)==0);
  }
  for(position=0;position<2;++position) {
    seam s=initial(position);
    CHECK(run_seam(&s,&out)==NR_OK && s.call==6);
    CHECK(memcmp(out.public_key,s.vector.pub,65)==0 && memcmp(out.address,s.vector.address,20)==0);
  }
  for(position=0;position<6;++position) {
    seam s=initial(0);
    memcpy(s.vector.outputs[position],public_order,32);
    CHECK(run_seam(&s,&out)==(position==0?NR_MASTER_INVALID:NR_CHILD_INVALID));
    CHECK(s.call==position+1); zeros(&out);
  }
  for(position=1;position<6;++position) {
    seam s=initial(0);
    memcpy(s.vector.outputs[position],public_order,32); --s.vector.outputs[position][31];
    CHECK(run_seam(&s,&out)==NR_CHILD_INVALID && s.call==position+1); zeros(&out);
  }
  { seam s=initial(0); memset(s.vector.outputs[0],0,32); CHECK(run_seam(&s,&out)==NR_MASTER_INVALID && s.call==1); zeros(&out); }
  for(position=0;position<6;++position) {
    seam s=initial(0); s.fail_call=position;
    CHECK(run_seam(&s,&out)==NR_PROVIDER && s.call==position+1); zeros(&out);
    s=initial(0); s.cancel_call=position;
    CHECK(run_seam(&s,&out)==NR_CANCELLED); zeros(&out); atomic_store(&cancelled,0);
  }
  memset(&out,0xa5,sizeof(out)); atomic_store(&cancelled,1);
  CHECK(nr_derive_public(nr_vectors[0].seed,64,0,blind,32,&cancelled,deadline,&out)==NR_CANCELLED); zeros(&out); atomic_store(&cancelled,0);
  memset(&out,0xa5,sizeof(out));
  CHECK(nr_derive_public(nr_vectors[0].seed,64,0,blind,32,&cancelled,0,&out)==NR_EXPIRED); zeros(&out);
  memset(&out,0xa5,sizeof(out));
  CHECK(nr_derive_public(nr_vectors[0].seed,64,UINT32_C(2147483648),blind,32,&cancelled,deadline,&out)==NR_INDEX); zeros(&out);
  memset(&out,0xa5,sizeof(out));
  CHECK(nr_derive_public(nr_vectors[0].seed,63,0,blind,32,&cancelled,deadline,&out)==NR_LENGTH); zeros(&out);
  memset(&out,0xa5,sizeof(out));
  CHECK(nr_derive_public(nr_vectors[0].seed,64,0,blind,31,&cancelled,deadline,&out)==NR_LENGTH); zeros(&out);
  memset(&out,0xa5,sizeof(out));
  CHECK(nr_derive_public(NULL,64,0,blind,32,&cancelled,deadline,&out)==NR_NULL); zeros(&out);
  memset(&out,0xa5,sizeof(out));
  CHECK(nr_derive_public(nr_vectors[0].seed,64,0,blind,32,NULL,deadline,&out)==NR_NULL); zeros(&out);
  CHECK(nr_derive_public(nr_vectors[0].seed,64,0,blind,32,&cancelled,deadline,NULL)==NR_NULL);
  printf("PASS public seed-child identities=72 rare-valid-seams=2; checks=%u (includes output-zero bytes); no real secrets or wallet authority\n",checks);
  return 0;
}
