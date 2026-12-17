#define _GNU_SOURCE 1
#include "custody_host.h"
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

enum { CREATE_FAIL=1, COND_INIT_FAIL, IDLE_WAIT_FAIL, WORKER_WAIT_FAIL };
static int mode;
static atomic_int create_calls, init_calls, injected, reaper_exited;
static atomic_int payload_allocs, payload_clears, payload_frees, fault_armed;
static _Atomic(void *) payload_pointer;
static _Atomic(pthread_cond_t *) timer_condition;
static _Atomic(pthread_mutex_t *) timer_mutex;
static void *(*reaper_function)(void *);
static void *reaper_argument;
#define CHECK(x) do{if(!(x)){fprintf(stderr,"FAIL line=%d condition=%s\n",__LINE__,#x);_Exit(1);}}while(0)
static int zero(const void *p,size_t n){const unsigned char *b=p;unsigned any=0;for(size_t i=0;i<n;++i)any|=b[i];return any==0;}
static void tick(void){struct timespec t={0,2000000};while(nanosleep(&t,&t)!=0&&errno==EINTR){}}
static void wait_counter(atomic_int *value){for(unsigned i=0;i<5000;++i){if(atomic_load_explicit(value,memory_order_acquire))return;tick();}CHECK(0);}
static void wait_timer_mutex(void){for(unsigned i=0;i<5000;++i){if(atomic_load_explicit(&timer_mutex,memory_order_acquire))return;tick();}CHECK(0);}

void *__real_calloc(size_t,size_t);
void *__wrap_calloc(size_t n,size_t size){
  void *p=__real_calloc(n,size);
  if(p && n==1 && size==sizeof(vr_payload)){
    CHECK(atomic_load(&payload_pointer)==NULL);
    atomic_store(&payload_pointer,p);atomic_fetch_add(&payload_allocs,1);
  }
  return p;
}
void __real_vr_clear(void *,size_t);
void __wrap_vr_clear(void *p,size_t n){
  __real_vr_clear(p,n);
  if(p && p==atomic_load(&payload_pointer)){
    CHECK(n==sizeof(vr_payload) && zero(p,n));atomic_fetch_add(&payload_clears,1);
  }
}
void __real_free(void *);
void __wrap_free(void *p){
  if(p && p==atomic_load(&payload_pointer)){
    // Inspect only while the owner is about to free a still-live allocation.
    CHECK(zero(p,sizeof(vr_payload)));atomic_store(&payload_pointer,NULL);
    atomic_fetch_add_explicit(&payload_frees,1,memory_order_release);
  }
  __real_free(p);
}
int __real_pthread_cond_init(pthread_cond_t *,const pthread_condattr_t *);
int __wrap_pthread_cond_init(pthread_cond_t *condition,const pthread_condattr_t *attr){
  clockid_t clock=CLOCK_REALTIME;
  if(attr && pthread_condattr_getclock(attr,&clock)==0 && clock==CLOCK_MONOTONIC){
    CHECK(atomic_load(&timer_condition)==NULL);atomic_store(&timer_condition,condition);atomic_fetch_add(&init_calls,1);
    if(mode==COND_INIT_FAIL)return ENOMEM;
  }
  return __real_pthread_cond_init(condition,attr);
}
static void *reaper_trampoline(void *unused){(void)unused;void *r=reaper_function(reaper_argument);atomic_store_explicit(&reaper_exited,1,memory_order_release);return r;}
int __real_pthread_create(pthread_t *,const pthread_attr_t *,void *(*)(void *),void *);
int __wrap_pthread_create(pthread_t *thread,const pthread_attr_t *attr,void *(*function)(void *),void *arg){
  int call=atomic_fetch_add(&create_calls,1);
  if(call==0 && atomic_load(&timer_condition)!=NULL){
    int detached=0;CHECK(attr && pthread_attr_getdetachstate(attr,&detached)==0 && detached==PTHREAD_CREATE_DETACHED);
    if(mode==CREATE_FAIL)return EAGAIN;
    reaper_function=function;reaper_argument=arg;
    return __real_pthread_create(thread,attr,reaper_trampoline,NULL);
  }
  return __real_pthread_create(thread,attr,function,arg);
}
int __real_pthread_cond_wait(pthread_cond_t *,pthread_mutex_t *);
int __real_pthread_cond_timedwait(pthread_cond_t *,pthread_mutex_t *,const struct timespec *);
static int wait_result(pthread_cond_t *condition,int result){
  if(condition==atomic_load(&timer_condition) && atomic_exchange(&fault_armed,0)){
    CHECK(result==0 || result==ETIMEDOUT);atomic_fetch_add(&injected,1);return EINVAL;
  }
  return result;
}
int __wrap_pthread_cond_wait(pthread_cond_t *condition,pthread_mutex_t *mutex){
  if(condition==atomic_load(&timer_condition))atomic_store_explicit(&timer_mutex,mutex,memory_order_release);
  return wait_result(condition,__real_pthread_cond_wait(condition,mutex));
}
int __wrap_pthread_cond_timedwait(pthread_cond_t *condition,pthread_mutex_t *mutex,const struct timespec *until){
  if(condition==atomic_load(&timer_condition))atomic_store_explicit(&timer_mutex,mutex,memory_order_release);
  return wait_result(condition,__real_pthread_cond_timedwait(condition,mutex,until));
}
static void trigger_wait_error(void){
  wait_timer_mutex();pthread_mutex_t *mutex=atomic_load(&timer_mutex);pthread_cond_t *condition=atomic_load(&timer_condition);
  // Use the associated real mutex. The real wait returns with it re-acquired;
  // changing only the return code preserves the host's required lock state.
  CHECK(pthread_mutex_lock(mutex)==0);atomic_store(&fault_armed,1);CHECK(pthread_cond_signal(condition)==0);CHECK(pthread_mutex_unlock(mutex)==0);
  wait_counter(&reaper_exited);CHECK(atomic_load(&injected)==1);
}
static void refused_after_timer_failure(void){
  nh_draft_info rejected;memset(&rejected,0xa5,sizeof(rejected));int allocations_before=atomic_load(&payload_allocs);
  CHECK(nh_draft_prepare(&rejected)==NH_CLOCK && zero(&rejected,sizeof(rejected)));
  CHECK(atomic_load(&payload_allocs)==allocations_before);
}

static pthread_mutex_t worker_gate=PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t worker_changed=PTHREAD_COND_INITIALIZER;
static atomic_int seal_entered;static int released;
int public_seal(void *,const vault_metadata *,const uint8_t *,size_t,vault_blob *);
static int blocked_seal(void *context,const vault_metadata *metadata,const uint8_t *plain,size_t length,vault_blob *out){
  (void)context;CHECK(length==81 && memcmp(plain,"SFRECOV1",8)==0);
  CHECK(pthread_mutex_lock(&worker_gate)==0);atomic_store_explicit(&seal_entered,1,memory_order_release);
  while(!released)CHECK(pthread_cond_wait(&worker_changed,&worker_gate)==0);
  CHECK(pthread_mutex_unlock(&worker_gate)==0);
  // Main checked no clear/free while stopped; callback remains the valid owner.
  CHECK(length==81 && memcmp(plain,"SFRECOV1",8)==0);
  return public_seal(NULL,metadata,plain,length,out);
}
typedef struct {uint64_t id;int fd;nh_code code;np_result result;} work;
static void *publish_worker(void *arg){work *w=arg;w->code=nh_draft_publish(w->id,w->fd,blocked_seal,NULL,&w->result);return NULL;}
static void record_name(const uint8_t id[16],char name[42]){const char *hex="0123456789abcdef";memcpy(name,"task-",5);for(size_t i=0;i<16;++i){name[5+2*i]=hex[id[i]>>4];name[6+2*i]=hex[id[i]&15];}memcpy(name+37,".sft",5);}

int main(int argc,char **argv){
  CHECK(argc>=2);mode=atoi(argv[1]);CHECK(mode>=CREATE_FAIL && mode<=WORKER_WAIT_FAIL);
  if(mode==CREATE_FAIL || mode==COND_INIT_FAIL){
    uint64_t id=0;nh_draft_info info;CHECK(nh_begin(&id)==NH_OK && id>0);memset(&info,0xa5,sizeof(info));
    CHECK(nh_draft_prepare_existing(id,&info)==NH_CLOCK && zero(&info,sizeof(info)));
    CHECK(nh_cancel(id)==NH_HANDLE && atomic_load(&payload_allocs)==0);
    CHECK(atomic_load(&init_calls)==1 && atomic_load(&create_calls)==(mode==CREATE_FAIL?1:0));
    refused_after_timer_failure();CHECK(atomic_load(&init_calls)==1);
    printf("PASS timer-init-%s: NH_CLOCK, zero outputs, consumed handle, no owned payload, once failure remains closed\n",mode==CREATE_FAIL?"pthread-create":"condition-init");return 0;
  }
  nh_draft_info info;CHECK(nh_draft_prepare(&info)==NH_OK && info.id>0 && info.payload_length==81);
  CHECK(atomic_load(&payload_allocs)==1 && atomic_load(&payload_frees)==0);
  if(mode==IDLE_WAIT_FAIL){
    int clears_before=atomic_load(&payload_clears);trigger_wait_error();
    // No secret API invoked between successful prepare and this observation.
    CHECK(atomic_load(&payload_frees)==1 && atomic_load(&payload_clears)>clears_before && atomic_load(&payload_pointer)==NULL);
    CHECK(nh_cancel(info.id)==NH_HANDLE);refused_after_timer_failure();
    puts("PASS idle-wait-error: reaper exited, owned payload observed zero before free without another secret call, later draft rejected");return 0;
  }
  CHECK(argc==3 && mkdir(argv[2],0700)==0);int fd=open(argv[2],O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);CHECK(fd>=0);
  uint8_t nonce[12],aad[VAULT_AAD_BYTES];memset(nonce,0x31,sizeof(nonce));CHECK(nh_draft_bind(info.id,nonce,sizeof(nonce),aad)==NH_OK);
  work w={.id=info.id,.fd=fd};pthread_t thread;CHECK(pthread_create(&thread,NULL,publish_worker,&w)==0);wait_counter(&seal_entered);
  int clears_before=atomic_load(&payload_clears);trigger_wait_error();
  // Fail before resuming a callback if it was prematurely freed: no UAF probe.
  CHECK(atomic_load(&payload_frees)==0 && atomic_load(&payload_clears)==clears_before);
  CHECK(pthread_mutex_lock(&worker_gate)==0);released=1;CHECK(pthread_cond_signal(&worker_changed)==0);CHECK(pthread_mutex_unlock(&worker_gate)==0);
  CHECK(pthread_join(thread,NULL)==0);CHECK(w.code==NH_CLOCK && w.result.outcome==NP_NONE && zero(&w.result,sizeof(w.result)));
  CHECK(atomic_load(&payload_frees)==1 && atomic_load(&payload_clears)>clears_before && atomic_load(&payload_pointer)==NULL);
  char name[42];record_name(info.wallet_id,name);struct stat s;errno=0;CHECK(fstatat(fd,name,&s,AT_SYMLINK_NOFOLLOW)!=0 && errno==ENOENT);
  CHECK(close(fd)==0);refused_after_timer_failure();
  puts("PASS worker-wait-error: timer revoked active owner without early clear/free; callback returned, NH_CLOCK/NONE/zero output, payload wiped/freed, no record published");return 0;
}
