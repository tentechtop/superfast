#define _GNU_SOURCE 1
#include "custody_host.h"
#include "custody_directory.h"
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

nh_code nh_test_begin(uint64_t ttl,uint64_t *id);
int public_unseal(void*,const vault_record*,uint8_t*,size_t,size_t*);
int public_seal(void*,const vault_metadata*,const uint8_t*,size_t,vault_blob*);
static unsigned assertions,groups;static atomic_uint wipes;
#define REQUIRE(x) do {++assertions;if(!(x)){fprintf(stderr,"FAIL line=%d expression=%s\n",__LINE__,#x);exit(1);}}while(0)
static int zero(const void *p,size_t n){const uint8_t *b=p;unsigned any=0;for(size_t i=0;i<n;++i)any|=b[i];return any==0;}
void __real_vr_clear(void*,size_t);
void __wrap_vr_clear(void *p,size_t n){__real_vr_clear(p,n);if(!zero(p,n))abort();++wipes;}
long __real_syscall(long,...);
static int random_mode,random_calls;
long __wrap_syscall(long number,...) {
  va_list a;va_start(a,number);void *out=va_arg(a,void*);size_t n=va_arg(a,size_t);unsigned flags=va_arg(a,unsigned);va_end(a);
  if(number!=__NR_getrandom){errno=ENOSYS;return -1;}
  ++random_calls;
  if(random_mode==1){errno=EAGAIN;return -1;}
  if(random_mode==2){if(random_calls==1){memset(out,0x22,3);return 3;}errno=EIO;return -1;}
  if(random_mode==3)return 0;
  if(random_mode==4){if(random_calls==1){errno=EINTR;return -1;}size_t count=n>3?3:n;memset(out,0x22,count);return (long)count;}
  if(random_mode==5){errno=ENOSYS;return -1;}
  return __real_syscall(number,out,n,flags);
}
uid_t __real_geteuid(void);static int wrong_owner;
uid_t __wrap_geteuid(void){return __real_geteuid()+(wrong_owner?1:0);}
static uint64_t begin(void){uint64_t id=0;REQUIRE(nh_begin(&id)==NH_OK&&id>0);return id;}
static void nap(void){struct timespec t={0,250000000};while(nanosleep(&t,&t)!=0&&errno==EINTR){}}
static void load(const char *root,const char *name,vault_blob *out){
 char p[1024];REQUIRE(snprintf(p,sizeof(p),"%s/%s.bin",root,name)>0);FILE *f=fopen(p,"rb");REQUIRE(f!=NULL);
 memset(out,0,sizeof(*out));out->length=fread(out->bytes,1,sizeof(out->bytes),f);REQUIRE(!ferror(f)&&feof(f));REQUIRE(fclose(f)==0);
}
static int failing(void *c,const vault_record *r,uint8_t *p,size_t cap,size_t *n){(void)c;(void)r;memset(p,0xa5,cap);*n=cap;return 0;}
static int cancelling(void *c,const vault_record *r,uint8_t *p,size_t cap,size_t *n){
 int good=public_unseal(NULL,r,p,cap,n);REQUIRE(nh_cancel(*(uint64_t*)c)==NH_OK);return good;
}
static int expiring(void *c,const vault_record *r,uint8_t *p,size_t cap,size_t *n){(void)c;int good=public_unseal(NULL,r,p,cap,n);nap();return good;}
static pthread_mutex_t block_lock=PTHREAD_MUTEX_INITIALIZER;static pthread_cond_t condition=PTHREAD_COND_INITIALIZER;
static int entered,released;
static int blocking(void *c,const vault_record *r,uint8_t *p,size_t cap,size_t *n){
 (void)c;pthread_mutex_lock(&block_lock);entered=1;pthread_cond_signal(&condition);while(!released)pthread_cond_wait(&condition,&block_lock);pthread_mutex_unlock(&block_lock);
 return public_unseal(NULL,r,p,cap,n);
}
typedef struct {uint64_t id;vault_blob *blob;uint8_t wallet[16];nh_code code;nr_identity out;} race;
static void *worker(void *p){race *r=p;r->code=nh_verify_cipher(r->id,r->wallet,r->blob->bytes,r->blob->length,blocking,NULL,&r->out);return NULL;}
int main(int argc,char **argv){
 REQUIRE(argc==3);vault_blob valid,mutated,generated;nr_identity out,generated_identity;
 uint8_t wallet[16]={7};load(argv[1],"valid",&valid);
 const char *names[]={"valid","tag","cipher","aad","nonce","identity-address","identity-public","metadata-profile","metadata-index","wallet","payload-magic","payload-profile","entropy"};
 const nh_code codes[]={NH_OK,NH_AUTH,NH_AUTH,NH_AUTH,NH_AUTH,NH_IDENTITY,NH_IDENTITY,NH_PAYLOAD,NH_PAYLOAD,NH_CONTAINER,NH_PAYLOAD,NH_PAYLOAD,NH_IDENTITY};
 for(size_t i=0;i<sizeof(codes)/sizeof(codes[0]);++i){load(argv[1],names[i],&mutated);memset(&out,0xa5,sizeof(out));uint64_t id=begin();
   REQUIRE(nh_verify_cipher(id,wallet,mutated.bytes,mutated.length,public_unseal,NULL,&out)==codes[i]);
   if(codes[i]!=NH_OK)REQUIRE(zero(&out,sizeof(out)));else REQUIRE(out.address[0]==0x9c&&out.address[19]==0xa6);
   REQUIRE(nh_verify_cipher(id,wallet,valid.bytes,valid.length,public_unseal,NULL,&out)==NH_HANDLE);REQUIRE(zero(&out,sizeof(out)));++groups;
 }
 for(int mode=1;mode<=5;++mode){random_mode=mode;random_calls=0;uint64_t id=begin();
   nh_code code=nh_generate_cipher(id,public_seal,NULL,&generated,&generated_identity);
   REQUIRE(code==(mode==4?NH_OK:NH_RANDOM));
   if(code!=NH_OK){REQUIRE(zero(&generated,sizeof(generated)));REQUIRE(zero(&generated_identity,sizeof(generated_identity)));}
   else REQUIRE(random_calls>20);++groups;
 }
 random_mode=0;random_calls=0;
 uint64_t id=begin();REQUIRE(nh_generate_cipher(id,public_seal,NULL,&generated,&generated_identity)==NH_OK);
 vault_record record;REQUIRE(vault_decode(generated.bytes,generated.length,vault_default_limits(),&record)==VAULT_OK);
 REQUIRE(nh_verify_cipher(begin(),record.metadata.wallet_id,generated.bytes,generated.length,public_unseal,NULL,&out)==NH_OK);
 REQUIRE(memcmp(&out,&generated_identity,sizeof(out))==0);++groups;
 id=begin();REQUIRE(nh_verify_cipher(id,wallet,valid.bytes,valid.length,failing,NULL,&out)==NH_AUTH);REQUIRE(zero(&out,sizeof(out)));++groups;
 id=begin();REQUIRE(nh_verify_cipher(id,wallet,valid.bytes,valid.length,cancelling,&id,&out)==NH_CANCELLED);REQUIRE(zero(&out,sizeof(out)));++groups;
 REQUIRE(nh_test_begin(100,&id)==NH_OK);REQUIRE(nh_verify_cipher(id,wallet,valid.bytes,valid.length,expiring,NULL,&out)==NH_EXPIRED);REQUIRE(zero(&out,sizeof(out)));++groups;
 id=begin();REQUIRE(nh_cancel(id)==NH_OK);REQUIRE(nh_cancel(id)==NH_HANDLE);REQUIRE(nh_verify_cipher(id,wallet,valid.bytes,valid.length,public_unseal,NULL,&out)==NH_HANDLE);++groups;
 race r={.id=begin(),.blob=&valid,.wallet={7}};pthread_t thread;REQUIRE(pthread_create(&thread,NULL,worker,&r)==0);
 pthread_mutex_lock(&block_lock);while(!entered)pthread_cond_wait(&condition,&block_lock);pthread_mutex_unlock(&block_lock);
 REQUIRE(nh_verify_cipher(r.id,wallet,valid.bytes,valid.length,public_unseal,NULL,&out)==NH_BUSY);REQUIRE(zero(&out,sizeof(out)));
 REQUIRE(nh_cancel(r.id)==NH_OK);pthread_mutex_lock(&block_lock);released=1;pthread_cond_signal(&condition);pthread_mutex_unlock(&block_lock);
 REQUIRE(pthread_join(thread,NULL)==0);REQUIRE(r.code==NH_CANCELLED&&zero(&r.out,sizeof(r.out)));++groups;
 // Fixed private context root, real UID and syscall-backed store composition.
 char backup[1024],child[1024],link[1024];REQUIRE(mkdir(argv[2],0700)==0);
 REQUIRE(snprintf(backup,sizeof(backup),"%s/no_backup",argv[2])>0);REQUIRE(mkdir(backup,0700)==0);
 int fds[3];REQUIRE(nd_open(argv[2],fds)==ND_OK);vault_store *store=NULL;vs_result stored;
 REQUIRE(vs_open(fds[2],&store)==VS_OK);REQUIRE(vs_create(store,wallet,valid.bytes,valid.length,&stored)==VS_OK&&stored.durable);
 REQUIRE(vs_load(store,wallet,&stored)==VS_OK&&stored.present&&!stored.durable);
 REQUIRE(nh_verify_cipher(begin(),wallet,stored.blob.bytes,stored.blob.length,public_unseal,NULL,&out)==NH_OK);
 vs_close(store);REQUIRE(nd_close(fds,ND_OK)==ND_OK);++groups;
 REQUIRE(snprintf(child,sizeof(child),"%s/superfast-wallet-vault-v1",backup)>0);
 REQUIRE(chmod(child,0755)==0);REQUIRE(nd_open(argv[2],fds)==ND_POLICY);nd_close(fds,ND_POLICY);REQUIRE(chmod(child,0700)==0);++groups;
 wrong_owner=1;REQUIRE(nd_open(argv[2],fds)==ND_POLICY);nd_close(fds,ND_POLICY);wrong_owner=0;++groups;
 REQUIRE(snprintf(link,sizeof(link),"%s-alias",argv[2])>0);REQUIRE(symlink(argv[2],link)==0);
 REQUIRE(nd_open(link,fds)==ND_POLICY);nd_close(fds,ND_POLICY);++groups;
 REQUIRE(nd_open("/tmp/../tmp",fds)==ND_POLICY);nd_close(fds,ND_POLICY);++groups;
 uint64_t ids[8];for(unsigned i=0;i<8;++i)ids[i]=begin();id=99;REQUIRE(nh_begin(&id)==NH_HANDLES&&id==0);for(unsigned i=0;i<8;++i)REQUIRE(nh_cancel(ids[i])==NH_OK);++groups;
 REQUIRE(wipes>0);printf("PASS native custody host: groups=%u assertions=%u observed_zeroized_clears=%u; public fixtures/ephemeral test entropy only; Linux kernel, not Android auth or APP UID\n",groups,assertions,wipes);
 return 0;
}
