#define _GNU_SOURCE 1
#include "creation_observation.h"
#include "vault_store.h"
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <pthread.h>
#include <signal.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>

static unsigned groups,checks,kills;static vault_blob fixture;static vault_metadata identity;
static atomic_int fault_after_rename,renamed,hold_sync,entered_sync,release_sync;
static int cut_mode,cut_pipe=-1;
int __real_fsync(int);int __real_renameat(int,const char*,int,const char*);
static void check(int good,unsigned line){++checks;if(!good){fprintf(stderr,"FAIL public observation check line=%u\n",line);exit(1);}}
#define CHECK(x) check((x),__LINE__)
static int is_responsibility_name(const char *s){return strstr(s,"53464352454154454f42533030303031")!=NULL;}
static void parked(void){char ready='X';if(write(cut_pipe,&ready,1)!=1)_exit(31);alarm(10);for(;;)pause();}
int __wrap_renameat(int oldfd,const char *old,int newfd,const char *name){int rc=__real_renameat(oldfd,old,newfd,name);if(rc==0&&is_responsibility_name(name))atomic_store(&renamed,1);return rc;}
int __wrap_fsync(int fd){
  struct stat s;if(fstat(fd,&s)==0){
    if(cut_mode==1&&S_ISREG(s.st_mode)){char magic[8]={0};if(pread(fd,magic,8,44)==8&&!memcmp(magic,"SFCRSP01",8))parked();}
    if(S_ISDIR(s.st_mode)&&atomic_exchange(&renamed,0)){
      if(cut_mode==2)parked();
      if(atomic_load(&hold_sync)){atomic_store(&entered_sync,1);while(!atomic_load(&release_sync))usleep(1000);}
      int rc=__real_fsync(fd);if(atomic_exchange(&fault_after_rename,0)){errno=EIO;return -1;}return rc;
    }
  }
  return __real_fsync(fd);
}
typedef struct{int parent;int error;} key_context;
static int key_inventory(void *ctx,const uint8_t *id,co_key_facts *out){key_context *k=ctx;if(k->error)return 0;struct stat s;int exists=fstatat(k->parent,"fixture-system-key",&s,AT_SYMLINK_NOFOLLOW)==0;out->known_key_exists=id?exists:0;out->unowned_keys=id?0:(uint64_t)exists;return 1;}
static int scenario(int base,unsigned n){char name[24];snprintf(name,sizeof(name),"case-%u",n);CHECK(mkdirat(base,name,0700)==0);int fd=openat(base,name,O_RDONLY|O_DIRECTORY|O_CLOEXEC);CHECK(fd>=0);return fd;}
static void no_authority(const co_view *v){CHECK(!v->authenticated&&!v->backup_confirmed&&!v->creation_complete&&!v->fresh&&!v->funds_authorized);}
static void key_create(int parent){int fd=openat(parent,"fixture-system-key",O_WRONLY|O_CREAT|O_EXCL|O_CLOEXEC,0600);CHECK(fd>=0);CHECK(write(fd,"public-test-key-existence-only",30)==30);CHECK(fsync(fd)==0);CHECK(close(fd)==0);CHECK(fsync(parent)==0);}
static void cipher_create(int parent,int mutation){CHECK(mkdirat(parent,"superfast-wallet-vault-v1",0700)==0);int fd=openat(parent,"superfast-wallet-vault-v1",O_RDONLY|O_DIRECTORY|O_CLOEXEC);CHECK(fd>=0);vault_store *store=NULL;vs_result *result=calloc(1,sizeof(*result));CHECK(result!=NULL);CHECK(vs_open(fd,&store)==VS_OK);vault_blob bytes=fixture;
  if(mutation){vault_record parsed;CHECK(vault_decode(bytes.bytes,bytes.length,vault_default_limits(),&parsed)==VAULT_OK);parsed.metadata.address[0]^=1;CHECK(vault_encode(&parsed.metadata,parsed.ciphertext,parsed.ciphertext_length,vault_default_limits(),&bytes)==VAULT_OK);}
  CHECK(vs_create(store,identity.wallet_id,bytes.bytes,bytes.length,result)==VS_OK);vs_close(store);free(result);CHECK(close(fd)==0);
}
static co_claim *begin(int parent,key_context *key,co_view *v){co_claim *c=NULL;atomic_bool cancelled=false;CHECK(co_begin(parent,&identity,1,7,key_inventory,key,&cancelled,&c,v)==CO_OK);CHECK(c&&v->full_ack_this_call&&v->record.stage==1&&v->revision==0&&v->needs_observation);no_authority(v);return c;}
static void journal_name(char out[64],const char *suffix){snprintf(out,64,"task-53464352454154454f42533030303031%s",suffix);}
typedef struct{co_claim *c;co_code code;co_view v;} call;
static void *intent_thread(void *ctx){call *a=ctx;a->code=co_publish_intent(a->c,0,&a->v);return NULL;}
typedef struct{int parent;key_context key;co_claim *c;co_view v;co_code code;} begin_call;
static void *begin_thread(void *ctx){begin_call *a=ctx;atomic_bool cancelled=false;a->code=co_begin(a->parent,&identity,1,7,key_inventory,&a->key,&cancelled,&a->c,&a->v);return NULL;}
static void kill_case(int parent,int mode){
  int pipefd[2];CHECK(pipe(pipefd)==0);pid_t pid=fork();CHECK(pid>=0);
  if(pid==0){close(pipefd[0]);cut_pipe=pipefd[1];cut_mode=mode<=2?mode:0;key_context k={parent,0};co_view v;co_claim *c=begin(parent,&k,&v);
    if(mode==3)parked();CHECK(co_enter_key(c)==CO_OK);key_create(parent);if(mode==4)parked();
    CHECK(co_publish_intent(c,0,&v)==CO_OK);if(mode==5)parked();CHECK(co_enter_publish(c)==CO_OK);cipher_create(parent,0);if(mode==6)parked();
    if(mode==8)co_cancel(c);co_code report=co_report(c,1,1,&v);CHECK(report==(mode==8?CO_ACK_REVOKED:CO_OK));parked();_exit(32);
  }
  close(pipefd[1]);struct pollfd wait={pipefd[0],POLLIN,0};int signalled=poll(&wait,1,5000);char signal=0;int got=signalled>0&&read(pipefd[0],&signal,1)==1;
  (void)kill(pid,SIGKILL);int status=0;CHECK(waitpid(pid,&status,0)==pid);close(pipefd[0]);CHECK(got&&WIFSIGNALED(status)&&WTERMSIG(status)==SIGKILL);++kills;
  key_context k={parent,0};co_view v;co_code seen=co_observe(parent,key_inventory,&k,&v);CHECK(seen==CO_OK||seen==CO_INCOMPLETE);CHECK(v.needs_observation);no_authority(&v);
  co_claim *fresh=NULL;atomic_bool cancelled=false;co_code restart=co_begin(parent,&identity,1,9,key_inventory,&k,&cancelled,&fresh,&v);CHECK(restart==CO_CONFLICT||restart==CO_INCOMPLETE);CHECK(fresh==NULL);
  CHECK(co_observe(parent,key_inventory,&k,&v)==seen);
  if(mode>=6)CHECK(v.ciphertext==CO_MATCH_UNAUTHENTICATED&&!v.full_ack_this_call);
  if(mode==7)CHECK(v.record.stage==3&&v.record.outcome==1);
  if(mode==8)CHECK(v.record.stage==3&&v.record.outcome==4);
}
int main(int argc,char **argv){CHECK(argc==3);FILE *file=fopen(argv[2],"rb");CHECK(file!=NULL);fixture.length=fread(fixture.bytes,1,sizeof(fixture.bytes),file);CHECK(!ferror(file)&&fclose(file)==0);vault_record decoded;CHECK(vault_decode(fixture.bytes,fixture.length,vault_default_limits(),&decoded)==VAULT_OK);identity=decoded.metadata;
  CHECK(mkdir(argv[1],0700)==0);int base=open(argv[1],O_RDONLY|O_DIRECTORY|O_CLOEXEC);CHECK(base>=0);unsigned n=0;int fd=scenario(base,++n);key_context k={fd,0};co_view v;CHECK(co_observe(fd,key_inventory,&k,&v)==CO_OK&&!v.directory_present&&!v.needs_observation);no_authority(&v);close(fd);++groups;
  fd=scenario(base,++n);k=(key_context){fd,0};co_claim *c=begin(fd,&k,&v);co_claim *other=NULL;atomic_bool cancelled=false;CHECK(co_begin(fd,&identity,1,8,key_inventory,&k,&cancelled,&other,&v)==CO_CONFLICT&&other==NULL);CHECK(co_enter_publish(c)==CO_USED);CHECK(co_enter_key(c)==CO_STOPPED);co_destroy(c);CHECK(co_observe(fd,key_inventory,&k,&v)==CO_OK&&v.needs_observation&&!v.key_exists);no_authority(&v);close(fd);++groups;
  fd=scenario(base,++n);k=(key_context){fd,0};c=begin(fd,&k,&v);CHECK(co_enter_key(c)==CO_OK);key_create(fd);CHECK(co_publish_intent(c,0,&v)==CO_OK&&v.full_ack_this_call&&v.record.stage==2);CHECK(co_enter_publish(c)==CO_OK);cipher_create(fd,0);CHECK(co_report(c,1,3,&v)==CO_OK&&v.record.outcome==3);CHECK(co_enter_publish(c)==CO_STOPPED);co_destroy(c);CHECK(co_observe(fd,key_inventory,&k,&v)==CO_OK&&v.record.outcome==3&&v.ciphertext==CO_MATCH_UNAUTHENTICATED);no_authority(&v);close(fd);++groups;
  for(int kind=0;kind<2;++kind){fd=scenario(base,++n);k=(key_context){fd,0};if(kind)key_create(fd);else cipher_create(fd,0);CHECK(co_observe(fd,key_inventory,&k,&v)==CO_OK&&v.needs_observation);CHECK(kind?v.unowned_keys==1:v.unowned_files>=2);CHECK(co_begin(fd,&identity,2,7,key_inventory,&k,&cancelled,&other,&v)==CO_ORPHANS&&other==NULL);no_authority(&v);close(fd);++groups;}
  fd=scenario(base,++n);k=(key_context){fd,0};c=begin(fd,&k,&v);key_create(fd);cipher_create(fd,1);CHECK(co_observe(fd,key_inventory,&k,&v)==CO_OK&&v.ciphertext==CO_CIPHER_MISMATCH);no_authority(&v);co_destroy(c);close(fd);++groups;
  fd=scenario(base,++n);k=(key_context){fd,0};c=begin(fd,&k,&v);uint8_t bytes[CO_RECORD_BYTES];CHECK(co_encode_public(&v.record,bytes)==CO_OK);co_record r;CHECK(co_decode_public(bytes,sizeof(bytes)-1,0,&r)==CO_CORRUPT);bytes[56]^=1;CHECK(co_decode_public(bytes,sizeof(bytes),0,&r)==CO_CORRUPT);co_destroy(c);int root=openat(fd,"superfast-wallet-creation-v1",O_RDONLY|O_DIRECTORY|O_CLOEXEC);CHECK(root>=0);char name[64];journal_name(name,".sft");int record=openat(root,name,O_RDWR|O_CLOEXEC);CHECK(record>=0);uint8_t bad=0;CHECK(pwrite(record,&bad,1,44)==1);CHECK(fsync(record)==0&&close(record)==0);CHECK(co_observe(fd,key_inventory,&k,&v)==CO_CORRUPT&&v.needs_observation);no_authority(&v);close(root);close(fd);++groups;
  fd=scenario(base,++n);k=(key_context){fd,0};c=begin(fd,&k,&v);co_destroy(c);root=openat(fd,"superfast-wallet-creation-v1",O_RDONLY|O_DIRECTORY|O_CLOEXEC);CHECK(root>=0);journal_name(name,".lock");CHECK(unlinkat(root,name,0)==0);CHECK(co_observe(fd,key_inventory,&k,&v)==CO_INCOMPLETE);CHECK(faccessat(root,name,F_OK,0)!=0&&errno==ENOENT);close(root);close(fd);++groups;
  fd=scenario(base,++n);k=(key_context){fd,0};atomic_store(&fault_after_rename,1);CHECK(co_begin(fd,&identity,1,7,key_inventory,&k,&cancelled,&other,&v)==CO_WRITE_UNKNOWN&&other==NULL&&v.needs_observation&&!v.full_ack_this_call);CHECK(co_observe(fd,key_inventory,&k,&v)==CO_OK&&v.record.stage==1&&v.needs_observation);CHECK(co_begin(fd,&identity,1,7,key_inventory,&k,&cancelled,&other,&v)==CO_CONFLICT);close(fd);++groups;
  fd=scenario(base,++n);begin_call a={.parent=fd,.key={fd,0}},b={.parent=fd,.key={fd,0}};pthread_t ta,tb;CHECK(pthread_create(&ta,NULL,begin_thread,&a)==0&&pthread_create(&tb,NULL,begin_thread,&b)==0);CHECK(pthread_join(ta,NULL)==0&&pthread_join(tb,NULL)==0);CHECK((a.code==CO_OK)+(b.code==CO_OK)==1);co_destroy(a.c);co_destroy(b.c);k=(key_context){fd,0};CHECK(co_observe(fd,key_inventory,&k,&v)==CO_OK&&v.needs_observation);close(fd);++groups;
  fd=scenario(base,++n);k=(key_context){fd,0};c=begin(fd,&k,&v);CHECK(co_enter_key(c)==CO_OK);key_create(fd);call pending={.c=c};atomic_store(&entered_sync,0);atomic_store(&release_sync,0);atomic_store(&hold_sync,1);CHECK(pthread_create(&ta,NULL,intent_thread,&pending)==0);for(unsigned i=0;i<2000&&!atomic_load(&entered_sync);++i)usleep(1000);CHECK(atomic_load(&entered_sync));co_cancel(c);atomic_store(&release_sync,1);CHECK(pthread_join(ta,NULL)==0);atomic_store(&hold_sync,0);CHECK(pending.code==CO_ACK_REVOKED&&pending.v.full_ack_this_call);CHECK(co_enter_publish(c)==CO_STOPPED);co_destroy(c);close(fd);++groups;
  fd=scenario(base,++n);k=(key_context){fd,1};CHECK(co_observe(fd,key_inventory,&k,&v)==CO_KEYS_UNKNOWN&&v.needs_observation);CHECK(co_begin(fd,&identity,1,7,key_inventory,&k,&cancelled,&other,&v)==CO_KEYS_UNKNOWN&&other==NULL);close(fd);++groups;
  fd=scenario(base,++n);k=(key_context){fd,0};c=begin(fd,&k,&v);pid_t forked=fork();CHECK(forked>=0);if(forked==0)_exit(co_enter_key(c)==CO_STOPPED?0:70);int forkstatus=0;CHECK(waitpid(forked,&forkstatus,0)==forked&&WIFEXITED(forkstatus)&&WEXITSTATUS(forkstatus)==0);CHECK(co_enter_key(c)==CO_OK);co_destroy(c);close(fd);++groups;
  fd=scenario(base,++n);k=(key_context){fd,0};c=begin(fd,&k,&v);CHECK(co_enter_key(c)==CO_OK);key_create(fd);call first={.c=c},second={.c=c};CHECK(pthread_create(&ta,NULL,intent_thread,&first)==0&&pthread_create(&tb,NULL,intent_thread,&second)==0);CHECK(pthread_join(ta,NULL)==0&&pthread_join(tb,NULL)==0);CHECK((first.code==CO_OK)+(second.code==CO_OK)==1);CHECK(first.code==CO_BUSY||first.code==CO_CONFLICT||second.code==CO_BUSY||second.code==CO_CONFLICT);CHECK(co_observe(fd,key_inventory,&k,&v)==CO_OK&&v.record.stage==2&&v.revision==1);co_destroy(c);close(fd);++groups;
  fd=scenario(base,++n);k=(key_context){fd,0};c=begin(fd,&k,&v);CHECK(co_enter_key(c)==CO_OK);key_create(fd);atomic_store(&fault_after_rename,1);CHECK(co_publish_intent(c,0,&v)==CO_WRITE_UNKNOWN&&!v.full_ack_this_call&&v.needs_observation);CHECK(co_enter_publish(c)==CO_STOPPED);co_destroy(c);CHECK(co_observe(fd,key_inventory,&k,&v)==CO_OK&&v.record.stage==2&&v.needs_observation&&!v.full_ack_this_call);close(fd);++groups;
  for(int mode=1;mode<=8;++mode){fd=scenario(base,++n);kill_case(fd,mode);close(fd);++groups;}
  close(base);printf("PASS public creation observation: groups=%u checks=%u SIGKILL_cases=%u; software key metadata fixtures, no Keystore/AppUID/auth or power-loss proof\n",groups,checks,kills);return 0;
}
