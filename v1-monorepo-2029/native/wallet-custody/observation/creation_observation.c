#define _GNU_SOURCE 1
#include "creation_observation.h"
#include "vault_store.h"
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <unistd.h>

static const char responsibility_child[]="superfast-wallet-creation-v1";
static const char vault_child[]="superfast-wallet-vault-v1";
static const uint8_t journal_id[16]={'S','F','C','R','E','A','T','E','O','B','S','0','0','0','0','1'};
struct co_claim {int parent,directory;pid_t process;co_record record;uint64_t revision;int key_entered,publish_entered,report_entered;
  pthread_mutex_t lock;atomic_bool stopped;co_key_inventory keys;void *key_context;};
static void uncertain(co_view *v){if(v){memset(v,0,sizeof(*v));v->responsibility=CO_RECORD_UNKNOWN;v->needs_observation=1;}}
static int nonzero(const uint8_t *p,size_t n){unsigned v=0;for(size_t i=0;i<n;++i)v|=p[i];return v!=0;}
static void put32(uint8_t *p,uint32_t v){for(unsigned i=0;i<4;++i)p[i]=(uint8_t)(v>>(8*i));}
static void put64(uint8_t *p,uint64_t v){for(unsigned i=0;i<8;++i)p[i]=(uint8_t)(v>>(8*i));}
static uint32_t get32(const uint8_t *p){uint32_t v=0;for(unsigned i=0;i<4;++i)v|=(uint32_t)p[i]<<(8*i);return v;}
static uint64_t get64(const uint8_t *p){uint64_t v=0;for(unsigned i=0;i<8;++i)v|=(uint64_t)p[i]<<(8*i);return v;}
static int binding(const vault_metadata *m){
  uint8_t profile[32],dummy[17]={0};vault_blob blob;vr_profile_digest(profile);
  int good=m&&memcmp(profile,m->profile_digest,32)==0&&vault_encode(m,dummy,sizeof(dummy),vault_default_limits(),&blob)==VAULT_OK;
  vr_clear(profile,sizeof(profile));vr_clear(&blob,sizeof(blob));return good;
}
co_code co_encode_public(const co_record *r,uint8_t out[CO_RECORD_BYTES]){
  if(!out)return CO_INPUT;memset(out,0,CO_RECORD_BYTES);
  if(!r||!binding(&r->identity)||!nonzero(r->operation_id,16)||r->source_epoch==0||r->source_epoch>INT64_MAX||
    (r->purpose!=1&&r->purpose!=2)||r->stage<1||r->stage>3||r->outcome>4||(r->stage!=3&&r->outcome))return CO_INPUT;
  memcpy(out,"SFCRSP01",8);out[8]=1;out[10]=(uint8_t)r->purpose;out[11]=(uint8_t)r->stage;out[12]=(uint8_t)r->outcome;
  memcpy(out+16,r->operation_id,16);put64(out+32,r->source_epoch);memcpy(out+40,r->identity.wallet_id,16);
  memcpy(out+56,r->identity.profile_digest,32);put32(out+88,r->identity.account_index);memcpy(out+92,r->identity.public_key,65);memcpy(out+157,r->identity.address,20);return CO_OK;
}
co_code co_decode_public(const uint8_t *p,size_t n,uint64_t revision,co_record *out){
  uint8_t check[CO_RECORD_BYTES];if(!out)return CO_INPUT;memset(out,0,sizeof(*out));
  if(!p||n!=CO_RECORD_BYTES||memcmp(p,"SFCRSP01",8)||p[8]!=1||p[9]||p[13]||p[14]||p[15])return CO_CORRUPT;
  co_record r;memset(&r,0,sizeof(r));r.purpose=p[10];r.stage=p[11];r.outcome=p[12];memcpy(r.operation_id,p+16,16);r.source_epoch=get64(p+32);
  r.identity.container_version=1;r.identity.local_aead_suite=1;memcpy(r.identity.wallet_id,p+40,16);memcpy(r.identity.profile_digest,p+56,32);
  r.identity.account_index=get32(p+88);memcpy(r.identity.public_key,p+92,65);memcpy(r.identity.address,p+157,20);
  if(co_encode_public(&r,check)!=CO_OK||revision!=r.stage-1||memcmp(check,p,n)){vr_clear(&r,sizeof(r));vr_clear(check,sizeof(check));return CO_CORRUPT;}
  *out=r;vr_clear(check,sizeof(check));return CO_OK;
}
static int directory_policy(int fd,int strict){struct stat s;return fstat(fd,&s)==0&&S_ISDIR(s.st_mode)&&s.st_uid==geteuid()&&s.st_gid==getegid()&&(strict?(s.st_mode&07777)==0700:(s.st_mode&0002)==0);}
static int same_inode(const struct stat *a,const struct stat *b){return a->st_dev==b->st_dev&&a->st_ino==b->st_ino;}
static int existing_child(int parent,const char *name,int *present){
  struct stat before,after;*present=0;
  if(fstatat(parent,name,&before,AT_SYMLINK_NOFOLLOW)!=0)return errno==ENOENT?-2:-1;
  *present=1;if(!S_ISDIR(before.st_mode))return -1;
  int fd=openat(parent,name,O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);
  if(fd<0)return -1;
  if(!directory_policy(fd,1)||fstat(fd,&after)!=0||!same_inode(&before,&after)){close(fd);return -1;}return fd;
}
static void names(const uint8_t id[16],char stem[38]){const char hex[]="0123456789abcdef";memcpy(stem,"task-",5);for(unsigned i=0;i<16;++i){stem[5+2*i]=hex[id[i]>>4];stem[6+2*i]=hex[id[i]&15];}stem[37]=0;}
static int named_file(int dir,const char *stem,const char *suffix){char name[48];struct stat s;
  size_t n=strlen(stem),m=strlen(suffix);if(n+m>=sizeof(name))return -1;memcpy(name,stem,n);memcpy(name+n,suffix,m+1);
  if(fstatat(dir,name,&s,AT_SYMLINK_NOFOLLOW)!=0)return errno==ENOENT?0:-1;
  return S_ISREG(s.st_mode)&&s.st_uid==geteuid()&&(s.st_mode&07777)==0600&&s.st_nlink==1?1:-1;
}
static co_code responsibility_entries(int dir,const char *stem){
  int fd=openat(dir,".",O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);if(fd<0)return CO_IO;DIR *d=fdopendir(fd);if(!d){close(fd);return CO_IO;}
  struct dirent *entry;co_code code=CO_OK;errno=0;
  while((entry=readdir(d))){const char *n=entry->d_name;if(!strcmp(n,".")||!strcmp(n,".."))continue;
    if(strncmp(n,stem,37)|| (strcmp(n+37,".sft")&&strcmp(n+37,".lock")&&strcmp(n+37,".pending"))){code=CO_POLICY;break;}}
  if(errno)code=CO_IO;if(closedir(d)!=0)code=CO_IO;return code;
}
static co_code load_record(int dir,co_view *v){
  char stem[38];names(journal_id,stem);int record=named_file(dir,stem,".sft"),lock=named_file(dir,stem,".lock"),pending=named_file(dir,stem,".pending");
  co_code entries=responsibility_entries(dir,stem);if(entries!=CO_OK){v->responsibility=CO_RECORD_UNKNOWN;return entries;}
  v->record_present=record==1;v->pending_present=pending==1;
  if(record<0||lock<0||pending<0){v->responsibility=CO_BAD_RECORD;return CO_CORRUPT;}
  if(!record||!lock){v->responsibility=CO_PARTIAL;return CO_INCOMPLETE;}
  tj_record *loaded=calloc(1,sizeof(*loaded));if(!loaded){v->responsibility=CO_RECORD_UNKNOWN;return CO_MEMORY;}
  /* Existing guard only under the cooperative no-delete contract; tj_load does
   * not touch pending/payload but synchronizes the guard. Never a durable ACK. */
  tj_code code=tj_load(dir,journal_id,loaded);v->guard_synchronized=code==TJ_OK;
  co_code result=code==TJ_BUSY?CO_BUSY:code==TJ_OK?CO_OK:code==TJ_IO?CO_IO:code==TJ_MEMORY?CO_MEMORY:code==TJ_FILE_POLICY||code==TJ_DIRECTORY_POLICY||code==TJ_UNSUPPORTED_FS?CO_POLICY:CO_CORRUPT;
  if(result==CO_OK&&(!loaded->present||loaded->durable||co_decode_public(loaded->payload,loaded->payload_length,loaded->revision,&v->record)!=CO_OK))result=CO_CORRUPT;
  if(result==CO_OK){v->revision=loaded->revision;v->responsibility=pending?CO_PARTIAL:CO_RECORDED;if(pending)result=CO_INCOMPLETE;}
  else v->responsibility=result==CO_CORRUPT?CO_BAD_RECORD:CO_RECORD_UNKNOWN;
  free(loaded);return result;
}
static co_code inventory_files(int parent,const co_record *r,co_view *v){
  int present=0,fd=existing_child(parent,vault_child,&present);if(fd==-2)return CO_OK;if(fd<0)return CO_POLICY;
  char known[38]={0};if(r)names(r->identity.wallet_id,known);
  int scan=openat(fd,".",O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);if(scan<0){close(fd);return CO_IO;}DIR *d=fdopendir(scan);if(!d){close(scan);close(fd);return CO_IO;}
  struct dirent *entry;co_code code=CO_OK;errno=0;
  while((entry=readdir(d))){const char *n=entry->d_name;if(!strcmp(n,".")||!strcmp(n,".."))continue;
    int owned=r&&!strncmp(n,known,37)&&(!strcmp(n+37,".sft")||!strcmp(n+37,".pending")||!strcmp(n+37,".lock"));
    if(!owned){if(v->unowned_files==UINT64_MAX){code=CO_IO;break;}++v->unowned_files;}
  }
  if(errno)code=CO_IO;if(closedir(d)!=0)code=CO_IO;
  if(code!=CO_OK||!r){close(fd);return code;}
  int record=named_file(fd,known,".sft"),guard=named_file(fd,known,".lock"),pending=named_file(fd,known,".pending");
  v->cipher_present=record==1;v->cipher_pending=pending==1;
  if(record<0||guard<0||pending<0)v->ciphertext=CO_CIPHER_INVALID;
  else if(pending||(!record&&guard)|| (record&&!guard))v->ciphertext=CO_CIPHER_UNKNOWN;
  else if(record){
    vault_store *store=NULL;vs_result *cipher=calloc(1,sizeof(*cipher));vault_record decoded;
    if(!cipher){close(fd);return CO_MEMORY;}
    vs_code status=vs_open(fd,&store);if(status==VS_OK)status=vs_load(store,r->identity.wallet_id,cipher);
    if(status!=VS_OK)v->ciphertext=status==VS_CORRUPT||status==VS_CONTAINER?CO_CIPHER_INVALID:CO_CIPHER_UNKNOWN;
    else if(!cipher->present||vault_decode(cipher->blob.bytes,cipher->blob.length,vault_default_limits(),&decoded)!=VAULT_OK)v->ciphertext=CO_CIPHER_INVALID;
    else {const vault_metadata *m=&decoded.metadata,*e=&r->identity;
      v->ciphertext=m->account_index==e->account_index&&!memcmp(m->profile_digest,e->profile_digest,32)&&!memcmp(m->public_key,e->public_key,65)&&!memcmp(m->address,e->address,20)?CO_MATCH_UNAUTHENTICATED:CO_CIPHER_MISMATCH;
    }
    vs_close(store);free(cipher);vr_clear(&decoded,sizeof(decoded));
  }
  return close(fd)==0?CO_OK:CO_IO;
}
co_code co_observe(int parent,co_key_inventory keys,void *context,co_view *out){
  if(!out)return CO_INPUT;memset(out,0,sizeof(*out));if(!keys||!directory_policy(parent,0)){uncertain(out);return CO_POLICY;}
  int present=0,dir=existing_child(parent,responsibility_child,&present);out->directory_present=present;
  co_code result=CO_OK;
  if(dir==-1){out->responsibility=CO_BAD_RECORD;result=CO_POLICY;}
  else if(dir>=0){out->needs_observation=1;result=load_record(dir,out);if(close(dir)!=0&&result==CO_OK)result=CO_IO;}
  const co_record *r=out->record.stage?&out->record:NULL;co_key_facts k={0};
  if(keys(context,r?r->identity.wallet_id:NULL,&k)&&(k.known_key_exists==0||k.known_key_exists==1)&&(r||!k.known_key_exists)){
    out->key_known=1;out->key_exists=r?k.known_key_exists:0;out->unowned_keys=k.unowned_keys;
  }else if(result==CO_OK)result=CO_KEYS_UNKNOWN;
  co_code files=inventory_files(parent,r,out);if(result==CO_OK&&files!=CO_OK)result=files;
  if(result!=CO_OK||out->unowned_keys||out->unowned_files||out->key_exists||out->cipher_present||out->cipher_pending)out->needs_observation=1;
  return result;
}
static co_code current(co_claim *c){
  struct stat held,named;if(fstat(c->directory,&held)!=0||fstatat(c->parent,responsibility_child,&named,AT_SYMLINK_NOFOLLOW)!=0||!same_inode(&held,&named)||!directory_policy(c->directory,1))return CO_POLICY;
  co_view v;memset(&v,0,sizeof(v));co_code code=load_record(c->directory,&v);uint8_t actual[CO_RECORD_BYTES],expected[CO_RECORD_BYTES];
  if(code==CO_OK&&(co_encode_public(&v.record,actual)!=CO_OK||co_encode_public(&c->record,expected)!=CO_OK||v.revision!=c->revision||memcmp(actual,expected,sizeof(actual))))code=CO_CONFLICT;
  return code;
}
static void acknowledgement(co_view *out,const co_record *r,uint64_t revision,int attempted,int ack){
  if(!out)return;memset(out,0,sizeof(*out));out->record=*r;out->revision=revision;out->write_attempted=attempted;out->full_ack_this_call=ack;out->needs_observation=1;out->directory_present=1;out->responsibility=ack?CO_RECORDED:CO_RECORD_UNKNOWN;out->record_present=ack;
}
static co_code write_stage(co_claim *c,const co_record *r,int present,uint64_t revision,co_view *out){
  uint8_t payload[CO_RECORD_BYTES];if(co_encode_public(r,payload)!=CO_OK)return CO_INPUT;
  tj_record *written=calloc(1,sizeof(*written));if(!written)return CO_MEMORY;
  tj_code status=tj_compare_and_swap(c->directory,journal_id,present,revision,payload,sizeof(payload),written);
  int ack=status==TJ_OK&&written->present&&written->durable&&written->revision==(present?revision+1:0)&&written->payload_length==sizeof(payload)&&!memcmp(written->payload,payload,sizeof(payload));
  acknowledgement(out,r,present?revision+1:0,1,ack);free(written);
  if(!ack){atomic_store(&c->stopped,1);return status==TJ_CONFLICT?CO_CONFLICT:status==TJ_BUSY?CO_BUSY:CO_WRITE_UNKNOWN;}
  c->record=*r;c->revision=present?revision+1:0;
  if(atomic_load(&c->stopped))return CO_ACK_REVOKED;
  return CO_OK;
}
co_code co_begin(int parent,const vault_metadata *identity,unsigned purpose,uint64_t epoch,co_key_inventory keys,void *context,const atomic_bool *cancelled,co_claim **handle,co_view *out){
  if(handle)*handle=NULL;uncertain(out);if(!handle||!out||!cancelled)return CO_INPUT;
  if(!binding(identity)||(purpose!=1&&purpose!=2)||!epoch||epoch>INT64_MAX)return CO_INPUT;
  if(atomic_load(cancelled))return CO_CANCELLED;
  co_code code=co_observe(parent,keys,context,out);
  if(out->directory_present)return code==CO_OK?CO_CONFLICT:code;
  if(code!=CO_OK)return code;if(out->needs_observation)return CO_ORPHANS;
  co_claim *c=calloc(1,sizeof(*c));if(!c)return CO_MEMORY;c->parent=c->directory=-1;c->process=getpid();atomic_init(&c->stopped,0);
  if(pthread_mutex_init(&c->lock,NULL)!=0){free(c);return CO_MEMORY;}
  c->record.identity=*identity;memset(c->record.identity.nonce,0,12);c->record.purpose=purpose;c->record.stage=1;c->record.source_epoch=epoch;c->keys=keys;c->key_context=context;
  size_t used=0;while(used<16){long n=syscall(__NR_getrandom,c->record.operation_id+used,16-used,1U);if(n<0&&errno==EINTR)continue;if(n<=0||n>16-(long)used){code=CO_RANDOM;goto failure;}used+=(size_t)n;}
  if(!nonzero(c->record.operation_id,16)){code=CO_RANDOM;goto failure;}
  if(atomic_load(cancelled)){code=CO_CANCELLED;goto failure;}
  c->parent=fcntl(parent,F_DUPFD_CLOEXEC,0);if(c->parent<0){code=CO_IO;goto failure;}
  if(mkdirat(parent,responsibility_child,0700)!=0){code=errno==EEXIST?CO_CONFLICT:CO_WRITE_UNKNOWN;goto failure;}
  int present=0;c->directory=existing_child(parent,responsibility_child,&present);
  if(c->directory<0||fsync(parent)!=0){code=CO_WRITE_UNKNOWN;goto failure;}
  code=write_stage(c,&c->record,0,0,out);
  if(code==CO_OK&&atomic_load(cancelled))code=CO_ACK_REVOKED;
  if(code!=CO_OK)goto failure;
  *handle=c;return CO_OK;
failure:
  if(!out->needs_observation)uncertain(out);
  if(code==CO_WRITE_UNKNOWN||code==CO_ACK_REVOKED){acknowledgement(out,&c->record,c->revision,1,code==CO_ACK_REVOKED);out->needs_observation=1;}
  co_destroy(c);return code;
}
static co_code acquire(co_claim *c){if(!c)return CO_INPUT;if(c->process!=getpid()||atomic_load(&c->stopped))return CO_STOPPED;int n=pthread_mutex_trylock(&c->lock);if(n!=0)return CO_BUSY;
  if(atomic_load(&c->stopped)){pthread_mutex_unlock(&c->lock);return CO_STOPPED;}co_code code=current(c);if(code!=CO_OK){atomic_store(&c->stopped,1);pthread_mutex_unlock(&c->lock);}return code;}
static co_code enter(co_claim *c,int publish){co_code code=acquire(c);if(code!=CO_OK)return code;int *used=publish?&c->publish_entered:&c->key_entered;
  if(c->record.stage!=(publish?2U:1U)||*used){code=CO_USED;atomic_store(&c->stopped,1);}else if(atomic_load(&c->stopped))code=CO_STOPPED;else *used=1;
  pthread_mutex_unlock(&c->lock);return code;}
co_code co_enter_key(co_claim *c){return enter(c,0);}
co_code co_enter_publish(co_claim *c){return enter(c,1);}
co_code co_publish_intent(co_claim *c,uint64_t revision,co_view *out){
  if(!out)return CO_INPUT;uncertain(out);co_code code=acquire(c);if(code!=CO_OK)return code;
  if(c->record.stage!=1||!c->key_entered||c->revision!=revision){code=CO_CONFLICT;atomic_store(&c->stopped,1);goto done;}
  co_key_facts k={0};if(!c->keys(c->key_context,c->record.identity.wallet_id,&k)||k.known_key_exists!=1||k.unowned_keys){code=CO_KEYS_UNKNOWN;atomic_store(&c->stopped,1);goto done;}
  co_record next=c->record;next.stage=2;code=write_stage(c,&next,1,revision,out);
done:
  pthread_mutex_unlock(&c->lock);return code;
}
co_code co_report(co_claim *c,uint64_t revision,unsigned outcome,co_view *out){
  uncertain(out);if(!out||outcome>4||!c)return CO_INPUT;if(c->process!=getpid())return CO_STOPPED;
  if(pthread_mutex_trylock(&c->lock)!=0)return CO_BUSY;
  co_code code=current(c);if(code!=CO_OK){atomic_store(&c->stopped,1);goto done;}
  if(c->record.stage!=2||!c->publish_entered||c->report_entered||c->revision!=revision){code=CO_CONFLICT;atomic_store(&c->stopped,1);goto done;}
  c->report_entered=1; // Public late-IO fact may be recorded after owner cancellation, once.
  co_record next=c->record;next.stage=3;next.outcome=outcome==1&&atomic_load(&c->stopped)?4:outcome;
  code=write_stage(c,&next,1,revision,out);atomic_store(&c->stopped,1);
done:
  pthread_mutex_unlock(&c->lock);return code;
}
void co_cancel(co_claim *c){if(c)atomic_store(&c->stopped,1);}
void co_destroy(co_claim *c){if(!c)return;co_cancel(c);if(c->directory>=0)close(c->directory);if(c->parent>=0)close(c->parent);pthread_mutex_destroy(&c->lock);vr_clear(c,sizeof(*c));free(c);}
const char *co_code_name(co_code c){static const char *const names[]={"OK","INPUT","MEMORY","POLICY","BUSY","CONFLICT","INCOMPLETE","CORRUPT","IO","WRITE_UNKNOWN","ACK_REVOKED","STOPPED","KEYS_UNKNOWN","ORPHANS","USED","RANDOM","CANCELLED"};return(unsigned)c<sizeof(names)/sizeof(names[0])?names[c]:"INTERNAL";}
