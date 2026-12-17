#define _GNU_SOURCE 1
#include "custody_host.h"
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>

nh_code nh_test_draft_prepare(uint64_t,nh_draft_info*);
int public_seal(void*,const vault_metadata*,const uint8_t*,size_t,vault_blob*);
int public_unseal(void*,const vault_record*,uint8_t*,size_t,size_t*);
static unsigned assertions,groups;
static atomic_uint payload_clears,all_clears,seal_calls;
#define CHECK(x) do{++assertions;if(!(x)){fprintf(stderr,"FAIL line=%d expression=%s\n",__LINE__,#x);exit(1);}}while(0)
static int zero(const void *v,size_t n){const uint8_t *p=v;unsigned any=0;for(size_t i=0;i<n;++i)any|=p[i];return any==0;}
void __real_vr_clear(void*,size_t);
void __wrap_vr_clear(void *p,size_t n){__real_vr_clear(p,n);if(!zero(p,n))abort();atomic_fetch_add(&all_clears,1);if(n==sizeof(vr_payload))atomic_fetch_add(&payload_clears,1);}
static void sleep_ms(unsigned ms){struct timespec t={(time_t)(ms/1000),(long)(ms%1000)*1000000};while(nanosleep(&t,&t)!=0&&errno==EINTR){}}
static pthread_mutex_t barrier=PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t signaler=PTHREAD_COND_INITIALIZER;
static int entered,released;
static atomic_int rng_mode,rng_calls;
long __real_syscall(long,...);
long __wrap_syscall(long number,...){
 va_list ap;va_start(ap,number);void *p=va_arg(ap,void*);size_t n=va_arg(ap,size_t);unsigned flags=va_arg(ap,unsigned);va_end(ap);
 if(number!=__NR_getrandom){errno=ENOSYS;return -1;}if(flags!=1U)abort();
 int call=atomic_fetch_add(&rng_calls,1)+1,mode=atomic_load(&rng_mode);
 if(mode==1){errno=EAGAIN;return -1;}
 if(mode==2){pthread_mutex_lock(&barrier);entered=1;pthread_cond_signal(&signaler);while(!released)pthread_cond_wait(&signaler,&barrier);pthread_mutex_unlock(&barrier);}
 if(mode==3){if(call==1){errno=EINTR;return -1;}size_t count=n>3?3:n;memset(p,0x22,count);return (long)count;}
 return __real_syscall(number,p,n,flags);
}
static int io_mode,io_seen,target_directory;
static char target_name[42];static uint64_t active_id;
int __real_fsync(int);
int __wrap_fsync(int fd){
 int result=__real_fsync(fd);struct stat s;
 if(!result && io_mode && !io_seen && fstat(fd,&s)==0 && S_ISDIR(s.st_mode) && faccessat(target_directory,target_name,F_OK,0)==0){
  io_seen=1;
  if(io_mode==1){errno=EIO;return -1;}
  if(io_mode==2)(void)nh_cancel(active_id);
  if(io_mode==3)sleep_ms(1200);
 }
 return result;
}
static void file_name(const uint8_t id[16]){const char *hex="0123456789abcdef";memcpy(target_name,"task-",5);for(size_t i=0;i<16;++i){target_name[5+i*2]=hex[id[i]>>4];target_name[6+i*2]=hex[id[i]&15];}memcpy(target_name+37,".sft",5);}
static int directory(const char *base,const char *name){char p[1024];CHECK(snprintf(p,sizeof(p),"%s/%s",base,name)>0);CHECK(mkdir(p,0700)==0);int fd=open(p,O_RDONLY|O_DIRECTORY|O_CLOEXEC|O_NOFOLLOW);CHECK(fd>=0);return fd;}
static nh_draft_info prepare(void){nh_draft_info info;CHECK(nh_draft_prepare(&info)==NH_OK);CHECK(info.id>0&&info.payload_length==81&&info.identity.account_index==0);return info;}
static void bind_draft(const nh_draft_info *info){uint8_t nonce[12],aad[165];memset(nonce,0x31,sizeof(nonce));CHECK(nh_draft_bind(info->id,nonce,sizeof(nonce),aad)==NH_OK);CHECK(memcmp(aad+12,info->wallet_id,16)==0&&memcmp(aad+28,info->identity.profile_digest,32)==0&&memcmp(aad+64,info->identity.public_key,65)==0&&memcmp(aad+129,info->identity.address,20)==0);CHECK(aad[149]==97&&aad[150]==0&&aad[153]==0x31);memset(nonce,0x55,sizeof(nonce));}
typedef struct {uint64_t id;int action;size_t offset;} seal_control;
static int seal(void *context,const vault_metadata *m,const uint8_t *p,size_t n,vault_blob *out){
 seal_control *c=context;atomic_fetch_add(&seal_calls,1);
 if(c && c->action==4){pthread_mutex_lock(&barrier);entered=1;pthread_cond_signal(&signaler);while(!released)pthread_cond_wait(&signaler,&barrier);pthread_mutex_unlock(&barrier);}
 if(n!=81 || memcmp(p,"SFRECOV1",8)!=0)abort(); // Active worker retains its owned payload after cancel.
 int good=public_seal(NULL,m,p,n,out);
 if(c){if(c->action==1)(void)nh_cancel(c->id);if(c->action==2)sleep_ms(1200);if(c->action==3)out->bytes[c->offset]^=1;if(c->action==5)return 0;}
 return good;
}
static void reopened(int fd,const nh_draft_info *info){vault_store *store=NULL;vs_result r;nr_identity identity;uint64_t id=0;CHECK(vs_open(fd,&store)==VS_OK);CHECK(vs_load(store,info->wallet_id,&r)==VS_OK&&r.present&&!r.durable);vs_close(store);CHECK(nh_begin(&id)==NH_OK);CHECK(nh_verify_cipher(id,info->wallet_id,r.blob.bytes,r.blob.length,public_unseal,NULL,&identity)==NH_OK);CHECK(memcmp(&identity,&info->identity,sizeof(identity))==0);}
typedef struct {uint64_t id;int fd;nh_code code;np_result result;nh_draft_info info;int generate;} work;
static void *worker(void *p){work *w=p;if(w->generate)w->code=nh_draft_prepare_existing(w->id,&w->info);else {seal_control c={w->id,4,0};w->code=nh_draft_publish(w->id,w->fd,seal,&c,&w->result);}return NULL;}
static void wait_entered(void){pthread_mutex_lock(&barrier);while(!entered)pthread_cond_wait(&signaler,&barrier);pthread_mutex_unlock(&barrier);}
static void release(void){pthread_mutex_lock(&barrier);released=1;pthread_cond_signal(&signaler);pthread_mutex_unlock(&barrier);}
static void barrier_reset(void){entered=released=0;}
int main(int argc,char **argv){
 CHECK(argc==2);CHECK(mkdir(argv[1],0700)==0);np_result result;nh_draft_info info;nh_code code;int fd;
 atomic_store(&rng_mode,1);memset(&info,0xa5,sizeof(info));CHECK(nh_draft_prepare(&info)==NH_RANDOM&&zero(&info,sizeof(info)));atomic_store(&rng_mode,0);++groups;
 atomic_store(&rng_mode,3);atomic_store(&rng_calls,0);info=prepare();CHECK(atomic_load(&rng_calls)>20);CHECK(nh_cancel(info.id)==NH_OK);atomic_store(&rng_mode,0);++groups;
 uint64_t id=0;CHECK(nh_begin(&id)==NH_OK);work generation={.id=id,.generate=1};pthread_t thread;barrier_reset();atomic_store(&rng_mode,2);CHECK(pthread_create(&thread,NULL,worker,&generation)==0);wait_entered();CHECK(nh_cancel(id)==NH_OK);release();CHECK(pthread_join(thread,NULL)==0);CHECK(generation.code==NH_CANCELLED&&zero(&generation.info,sizeof(generation.info)));atomic_store(&rng_mode,0);++groups;
 fd=directory(argv[1],"durable");info=prepare();bind_draft(&info);sleep_ms(20);
 uint8_t nonce[12]={0},aad[165];memset(aad,0xa5,sizeof(aad));CHECK(nh_draft_bind(info.id,nonce,12,aad)==NH_USED&&zero(aad,sizeof(aad)));
 CHECK(nh_draft_publish(info.id,fd,seal,NULL,&result)==NH_OK&&result.outcome==NP_DURABLE);CHECK(memcmp(&result.identity,&info.identity,sizeof(info.identity))==0);reopened(fd,&info);unsigned calls=atomic_load(&seal_calls);CHECK(nh_draft_publish(info.id,fd,seal,NULL,&result)==NH_HANDLE&&zero(&result,sizeof(result)));CHECK(atomic_load(&seal_calls)==calls);CHECK(close(fd)==0);++groups;
 fd=directory(argv[1],"cancel-before-auth");info=prepare();bind_draft(&info);unsigned clears=atomic_load(&payload_clears);CHECK(nh_cancel(info.id)==NH_OK);CHECK(atomic_load(&payload_clears)>clears);CHECK(nh_draft_publish(info.id,fd,seal,NULL,&result)==NH_HANDLE&&zero(&result,sizeof(result)));CHECK(close(fd)==0);++groups;
 fd=directory(argv[1],"expiry-idle");CHECK(nh_test_draft_prepare(500,&info)==NH_OK);bind_draft(&info);clears=atomic_load(&payload_clears);sleep_ms(700);CHECK(atomic_load(&payload_clears)>clears);CHECK(nh_draft_publish(info.id,fd,seal,NULL,&result)==NH_HANDLE&&zero(&result,sizeof(result)));CHECK(close(fd)==0);++groups;
 fd=directory(argv[1],"unbound");info=prepare();CHECK(nh_draft_publish(info.id,fd,seal,NULL,&result)==NH_USED&&zero(&result,sizeof(result)));CHECK(nh_draft_bind(info.id,nonce,12,aad)==NH_HANDLE);CHECK(close(fd)==0);++groups;
 for(int action=1;action<=2;++action){char name[32];snprintf(name,sizeof(name),"during-provider-%d",action);fd=directory(argv[1],name);if(action==2)CHECK(nh_test_draft_prepare(1000,&info)==NH_OK);else info=prepare();bind_draft(&info);seal_control c={info.id,action,0};code=nh_draft_publish(info.id,fd,seal,&c,&result);CHECK(code==(action==1?NH_CANCELLED:NH_EXPIRED));CHECK(result.outcome==NP_NONE&&zero(&result,sizeof(result)));file_name(info.wallet_id);CHECK(faccessat(fd,target_name,F_OK,0)!=0);CHECK(close(fd)==0);++groups;}
 const size_t offsets[]={12,28,60,65,129,149,153};
 for(size_t i=0;i<sizeof(offsets)/sizeof(offsets[0]);++i){char name[40];snprintf(name,sizeof(name),"bad-aad-%zu",offsets[i]);fd=directory(argv[1],name);info=prepare();bind_draft(&info);seal_control c={info.id,3,offsets[i]};CHECK(nh_draft_publish(info.id,fd,seal,&c,&result)==NH_CONTAINER&&zero(&result,sizeof(result)));file_name(info.wallet_id);CHECK(faccessat(fd,target_name,F_OK,0)!=0);CHECK(close(fd)==0);++groups;}
 fd=directory(argv[1],"auth-failure");info=prepare();bind_draft(&info);seal_control c={info.id,5,0};CHECK(nh_draft_publish(info.id,fd,seal,&c,&result)==NH_AUTH&&zero(&result,sizeof(result)));CHECK(close(fd)==0);++groups;
 fd=directory(argv[1],"concurrent");info=prepare();bind_draft(&info);work w={.id=info.id,.fd=fd};barrier_reset();CHECK(pthread_create(&thread,NULL,worker,&w)==0);wait_entered();CHECK(nh_draft_publish(info.id,fd,seal,NULL,&result)==NH_BUSY&&zero(&result,sizeof(result)));CHECK(nh_cancel(info.id)==NH_OK);release();CHECK(pthread_join(thread,NULL)==0);CHECK(w.code==NH_CANCELLED&&zero(&w.result,sizeof(w.result)));CHECK(close(fd)==0);++groups;
 fd=directory(argv[1],"conflict");info=prepare();bind_draft(&info);vault_metadata metadata={.container_version=1,.local_aead_suite=1};memcpy(metadata.wallet_id,info.wallet_id,16);memcpy(metadata.profile_digest,info.identity.profile_digest,32);memcpy(metadata.public_key,info.identity.public_key,65);memcpy(metadata.address,info.identity.address,20);uint8_t dummy[17]={0};vault_blob existing;CHECK(vault_encode(&metadata,dummy,17,vault_default_limits(),&existing)==VAULT_OK);vault_store *store=NULL;vs_result record;CHECK(vs_open(fd,&store)==VS_OK);CHECK(vs_create(store,info.wallet_id,existing.bytes,existing.length,&record)==VS_OK);vs_close(store);CHECK(nh_draft_publish(info.id,fd,seal,NULL,&result)==NH_CONFLICT&&result.outcome==NP_CONFLICT&&zero(&result.identity,sizeof(result.identity)));CHECK(vs_open(fd,&store)==VS_OK);CHECK(vs_load(store,info.wallet_id,&record)==VS_OK&&record.blob.length==existing.length&&memcmp(record.blob.bytes,existing.bytes,existing.length)==0);vs_close(store);CHECK(close(fd)==0);++groups;
 for(int mode=1;mode<=3;++mode){char name[32];snprintf(name,sizeof(name),"io-boundary-%d",mode);fd=directory(argv[1],name);if(mode==3)CHECK(nh_test_draft_prepare(1000,&info)==NH_OK);else info=prepare();bind_draft(&info);file_name(info.wallet_id);target_directory=fd;active_id=info.id;io_seen=0;io_mode=mode;code=nh_draft_publish(info.id,fd,seal,NULL,&result);io_mode=0;CHECK(io_seen==1);CHECK(code==(mode==1?NH_WRITE_UNKNOWN:mode==2?NH_CANCELLED:NH_EXPIRED));CHECK(result.outcome==(mode==1?NP_WRITE_UNKNOWN:NP_DURABLE_REVOKED));CHECK(memcmp(result.wallet_id,info.wallet_id,16)==0&&zero(&result.identity,sizeof(result.identity)));reopened(fd,&info);CHECK(nh_draft_publish(info.id,fd,seal,NULL,&result)==NH_HANDLE&&zero(&result,sizeof(result)));CHECK(close(fd)==0);++groups;}
 fd=directory(argv[1],"bad-directory");CHECK(fchmod(fd,0755)==0);info=prepare();bind_draft(&info);calls=atomic_load(&seal_calls);CHECK(nh_draft_publish(info.id,fd,seal,NULL,&result)==NH_STORAGE&&zero(&result,sizeof(result)));CHECK(calls==atomic_load(&seal_calls));CHECK(close(fd)==0);++groups;
 printf("PASS asynchronous native publication: groups=%u assertions=%u zeroized_calls=%u; public/ephemeral material; not Android auth or backup/funds approval\n",groups,assertions,atomic_load(&all_clears));
 return 0;
}
