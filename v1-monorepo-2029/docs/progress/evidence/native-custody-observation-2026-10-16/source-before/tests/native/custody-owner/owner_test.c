#define _GNU_SOURCE 1
#include "custody_host.h"
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
#include "owner_vectors.h"
int public_seal(void*,const vault_metadata*,const uint8_t*,size_t,vault_blob*);
int public_unseal(void*,const vault_record*,uint8_t*,size_t,size_t*);
nh_code nh_test_owner_shorten(uint64_t,uint64_t);
void __real_vr_clear(void*,size_t);
static unsigned groups;static atomic_uint assertions,cleared_payloads;
static void require(int good,unsigned line){++assertions;if(!good){fprintf(stderr,"FAIL public owner assertion line=%u\n",line);exit(1);}}
#define CHECK(x) require((x),__LINE__)
void __wrap_vr_clear(void *p,size_t n){int payload=p&&n==sizeof(vr_payload)&&memcmp(p,"SFRECOV1",8)==0;__real_vr_clear(p,n);if(payload){unsigned any=0;for(size_t i=0;i<n;++i)any|=((uint8_t*)p)[i];CHECK(!any);++cleared_payloads;}}
typedef struct{uint8_t words[1024];size_t n;uint64_t cancel;} display;
static int capture(void *ctx,const uint8_t *words,size_t n){display *d=ctx;if(n>sizeof(d->words))return 0;memcpy(d->words,words,n);d->n=n;if(d->cancel)CHECK(nh_cancel(d->cancel)==NH_OK);return 1;}
static int refuse(void *ctx,const uint8_t *words,size_t n){(void)ctx;(void)words;(void)n;return 0;}
static size_t challenge(display *d,uint8_t out[32]){size_t start=0,used=0;unsigned word=0;for(size_t i=0;i<=d->n;++i)if(i==d->n||d->words[i]==' '){if(word==0||word==11||word==23){if(used)out[used++]=' ';CHECK(i-start<=32-used);memcpy(out+used,d->words+start,i-start);used+=i-start;}++word;start=i+1;}CHECK(word==24);return used;}
static void create_ready(uint64_t *id,nh_draft_info *info){CHECK(nh_owner_begin(1,id)==NH_OK);CHECK(nh_owner_generate(*id,info)==NH_OK);}
static void backup_ready(uint64_t id){display d={0};unsigned positions[3]={99,99,99};uint8_t typed[32]={0};CHECK(nh_owner_show_backup(id,capture,&d)==NH_OK);CHECK(nh_owner_hide_backup(id,positions)==NH_OK);CHECK(positions[0]==0&&positions[1]==11&&positions[2]==23);size_t n=challenge(&d,typed);CHECK(nh_owner_verify_backup(id,typed,n)==NH_OK);vr_clear(&d,sizeof(d));vr_clear(typed,sizeof(typed));}
typedef struct{const owner_fact *fact;int cancel;uint64_t id;} provider;
static int seal_checked(void *ctx,const vault_metadata *meta,const uint8_t *plain,size_t n,vault_blob *out){provider *p=ctx;if(p&&p->fact){vr_material m;CHECK(vr_decode(plain,n,meta,&m)==VR_OK);CHECK(m.account_index==p->fact->index&&m.passphrase_length==p->fact->pl);CHECK(memcmp(m.passphrase,p->fact->p,m.passphrase_length)==0);vr_clear(&m,sizeof(m));}int good=public_seal(NULL,meta,plain,n,out);if(p&&p->cancel)CHECK(nh_cancel(p->id)==NH_OK);return good;}
static void bind_nonce(uint64_t id){uint8_t nonce[12],aad[165];memset(nonce,0x31,12);CHECK(nh_draft_bind(id,nonce,12,aad)==NH_OK);vr_clear(aad,sizeof(aad));}
static void reopen(int fd,const nh_draft_info *info){vault_store *store=NULL;vs_result *r=calloc(1,sizeof(*r));uint64_t id;nr_identity identity;CHECK(r!=NULL);CHECK(vs_open(fd,&store)==VS_OK);CHECK(vs_load(store,info->wallet_id,r)==VS_OK);CHECK(nh_begin(&id)==NH_OK);CHECK(nh_verify_cipher(id,info->wallet_id,r->blob.bytes,r->blob.length,public_unseal,NULL,&identity)==NH_OK);CHECK(memcmp(&identity,&info->identity,sizeof(identity))==0);vs_close(store);vr_clear(r,sizeof(*r));free(r);vr_clear(&identity,sizeof(identity));}
int main(int argc,char **argv){CHECK(argc==2);CHECK(mkdir(argv[1],0700)==0);int fd=open(argv[1],O_DIRECTORY|O_RDONLY|O_CLOEXEC);CHECK(fd>=0);uint64_t id=0;nh_draft_info info,copy;np_result result;
  CHECK(nh_begin(&id)==NH_OK);CHECK(nh_owner_arm(id)==NH_HANDLE);CHECK(nh_owner_check(id)==NH_HANDLE);CHECK(nh_cancel(id)==NH_OK);++groups;
  create_ready(&id,&info);CHECK(nh_owner_arm(id)==NH_USED);CHECK(nh_owner_public_plan(id,&copy)==NH_USED);uint8_t nonce[12]={0},aad[165];CHECK(nh_draft_bind(id,nonce,12,aad)==NH_USED);CHECK(nh_owner_check(id)==NH_HANDLE);++groups;
  create_ready(&id,&info);CHECK(nh_owner_show_backup(id,refuse,NULL)==NH_INPUT);CHECK(nh_owner_check(id)==NH_HANDLE);++groups;
  create_ready(&id,&info);display d={.cancel=id};CHECK(nh_owner_show_backup(id,capture,&d)==NH_CANCELLED);CHECK(nh_owner_check(id)==NH_HANDLE);vr_clear(&d,sizeof(d));++groups;
  create_ready(&id,&info);d=(display){0};unsigned positions[3];uint8_t typed[32]={0};CHECK(nh_owner_show_backup(id,capture,&d)==NH_OK);CHECK(nh_owner_hide_backup(id,positions)==NH_OK);size_t n=challenge(&d,typed);typed[0]^=1;CHECK(nh_owner_verify_backup(id,typed,n)==NH_INPUT);CHECK(nh_owner_check(id)==NH_HANDLE);vr_clear(&d,sizeof(d));vr_clear(typed,sizeof(typed));++groups;
  create_ready(&id,&info);backup_ready(id);CHECK(nh_owner_arm(id)==NH_OK);CHECK(nh_owner_arm(id)==NH_USED);CHECK(nh_owner_public_plan(id,&copy)==NH_OK);CHECK(memcmp(&copy.identity,&info.identity,sizeof(info.identity))==0);bind_nonce(id);CHECK(nh_draft_publish(id,fd,seal_checked,NULL,&result)==NH_OK&&result.outcome==NP_DURABLE);reopen(fd,&info);CHECK(nh_draft_publish(id,fd,seal_checked,NULL,&result)==NH_HANDLE);++groups;
  create_ready(&id,&info);unsigned before=cleared_payloads;CHECK(nh_test_owner_shorten(id,5)==NH_OK);for(unsigned i=0;i<200&&cleared_payloads==before;++i)usleep(10000);CHECK(cleared_payloads>before);CHECK(nh_owner_check(id)==NH_HANDLE);CHECK(nh_owner_arm(id)==NH_HANDLE);++groups;
  create_ready(&id,&info);backup_ready(id);CHECK(nh_owner_arm(id)==NH_OK);bind_nonce(id);provider cancel={NULL,1,id};CHECK(nh_draft_publish(id,fd,seal_checked,&cancel,&result)==NH_CANCELLED&&result.outcome==NP_NONE);++groups;
  for(size_t k=0;k<sizeof(owner_facts)/sizeof(owner_facts[0]);++k){const owner_fact *f=&owner_facts[k];CHECK(nh_owner_begin(2,&id)==NH_OK);CHECK(nh_owner_import(id,f->m,f->ml,f->p,f->pl,f->index,&info)==NH_OK);CHECK(info.identity.account_index==f->index&&memcmp(info.identity.public_key,f->pub,65)==0&&memcmp(info.identity.address,f->address,20)==0);CHECK(nh_owner_show_backup(id,capture,&d)==NH_USED);CHECK(nh_owner_public_plan(id,&copy)==NH_USED);CHECK(nh_owner_arm(id)==NH_OK);bind_nonce(id);provider p={f,0,id};CHECK(nh_draft_publish(id,fd,seal_checked,&p,&result)==NH_OK&&result.outcome==NP_DURABLE);reopen(fd,&info);++groups;}
  const owner_fact *f=&owner_facts[0];CHECK(nh_owner_begin(2,&id)==NH_OK);CHECK(nh_owner_import(id,f->m,f->ml,f->p,f->pl,UINT32_C(2147483648),&info)==NH_PAYLOAD);CHECK(nh_owner_check(id)==NH_HANDLE);++groups;
  CHECK(nh_owner_begin(2,&id)==NH_OK);uint8_t bad[1024];memcpy(bad,f->m,f->ml);bad[0]='z';CHECK(nh_owner_import(id,bad,f->ml,f->p,f->pl,0,&info)==NH_PAYLOAD);CHECK(nh_owner_check(id)==NH_HANDLE);vr_clear(bad,sizeof(bad));++groups;
  uint64_t oldid;create_ready(&oldid,&info);CHECK(nh_cancel(oldid)==NH_OK);create_ready(&id,&info);CHECK(id!=oldid);CHECK(nh_owner_verify_backup(oldid,(const uint8_t*)"x",1)==NH_HANDLE);CHECK(nh_owner_check(id)==NH_OK);CHECK(nh_cancel(id)==NH_OK);++groups;
  CHECK(close(fd)==0);vr_clear(&info,sizeof(info));vr_clear(&copy,sizeof(copy));vr_clear(&result,sizeof(result));printf("PASS protected native owner: groups=%u assertions=%u payload_clear_observations=%u; fixed public/ephemeral material, no human backup or Android auth approval\n",groups,assertions,cleared_payloads);return 0;
}
