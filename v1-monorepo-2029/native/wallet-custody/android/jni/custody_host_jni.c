#include <jni.h>
#include "custody_host.h"
#include "custody_directory.h"
#include <stdlib.h>
#include <string.h>

#define JNI_FN(name) Java_com_superfast_walletcustody_NativeVaultHost_##name
_Static_assert(NH_CANCELLED==6 && NH_USED==15 && NH_CONFLICT==16 && NH_WRITE_UNKNOWN==17 && NH_STORAGE==18,"JAVA_PUBLICATION_ABI");
_Static_assert(NP_DURABLE==1 && NP_WRITE_UNKNOWN==3 && NP_DURABLE_REVOKED==4,"JAVA_PUBLICATION_OUTCOMES");
_Static_assert(NH_HANDLE==4 && NH_EXPIRED==7 && NH_CLOCK==8,"JAVA_OWNER_CHECK_CODES");
static void fail(JNIEnv *env,const char *code) {
  if((*env)->ExceptionCheck(env))return;
  jclass type=(*env)->FindClass(env,"java/io/IOException");
  if(type)(*env)->ThrowNew(env,type,code);
}
static int copy_array(JNIEnv *env,jbyteArray array,uint8_t *out,size_t exact,size_t max,size_t *length) {
  if(!array)return 0;
  jsize n=(*env)->GetArrayLength(env,array);
  if(n<0 || (exact && (size_t)n!=exact) || (size_t)n>max)return 0;
  (*env)->GetByteArrayRegion(env,array,0,n,(jbyte*)out);
  if((*env)->ExceptionCheck(env))return 0;
  if(length)*length=(size_t)n;
  return 1;
}
static jbyteArray bytes(JNIEnv *env,const uint8_t *value,size_t length) {
  jbyteArray out=(*env)->NewByteArray(env,(jsize)length);
  if(out)(*env)->SetByteArrayRegion(env,out,0,(jsize)length,(const jbyte*)value);
  return out;
}
static int copy_path(JNIEnv *env,jstring path,char out[4097]) {
  if(!path)return 0;
  jsize length=(*env)->GetStringLength(env,path);
  if(length<2 || length>4096)return 0;
  const jchar *chars=(*env)->GetStringChars(env,path,NULL);
  if(!chars)return 0;
  int valid=1;
  for(jsize i=0;i<length;++i){if(chars[i]<0x20 || chars[i]>0x7e){valid=0;break;}out[i]=(char)chars[i];}
  (*env)->ReleaseStringChars(env,path,chars);return valid;
}
static void pack_identity(const nr_identity *identity,uint8_t packed[121]) {
  memcpy(packed,identity->profile_digest,32);
  for(unsigned i=0;i<4;++i)packed[32+i]=(uint8_t)(identity->account_index>>(i*8));
  memcpy(packed+36,identity->public_key,65);memcpy(packed+101,identity->address,20);
}
static void collect_exception(JNIEnv *env,const char **error) {
  if(!(*env)->ExceptionCheck(env))return;
  jthrowable exception=(*env)->ExceptionOccurred(env);(*env)->ExceptionClear(env);
  jclass oom=(*env)->FindClass(env,"java/lang/OutOfMemoryError");
  if(oom && (*env)->IsInstanceOf(env,exception,oom))*error="MEMORY";
  if(exception)(*env)->DeleteLocalRef(env,exception);
  if(oom)(*env)->DeleteLocalRef(env,oom);
  if((*env)->ExceptionCheck(env)){(*env)->ExceptionClear(env);*error="MEMORY";}
}
static void wipe_java(JNIEnv *env,jbyteArray array) {
  jbyte zero[256]={0};
  if(!array)return;
  jsize length=(*env)->GetArrayLength(env,array);
  for(jsize pos=0;pos<length;) {
    jsize n=length-pos>256?256:length-pos;
    (*env)->SetByteArrayRegion(env,array,pos,n,zero);pos+=n;
    if((*env)->ExceptionCheck(env))break;
  }
}
static int parse_owned(JNIEnv *env,jbyteArray blob,jbyteArray id,vault_record *record) {
  uint8_t expected[16]={0};vault_blob owned;int valid=0;
  vr_clear(&owned,sizeof(owned));vr_clear(record,sizeof(*record));
  if(!copy_array(env,id,expected,16,16,NULL) ||
     !copy_array(env,blob,owned.bytes,0,sizeof(owned.bytes),&owned.length))goto done;
  valid=vault_decode(owned.bytes,owned.length,vault_default_limits(),record)==VAULT_OK &&
    memcmp(expected,record->metadata.wallet_id,16)==0;
done:
  vr_clear(expected,sizeof(expected));vr_clear(&owned,sizeof(owned));return valid;
}
JNIEXPORT jbyteArray JNICALL JNI_FN(nativeLoad)(JNIEnv *env,jclass type,jstring path,jbyteArray id) {
  (void)type;
  char owned_path[4097]={0};uint8_t wallet_id[16]={0};
  int fds[3]={-1,-1,-1};vs_result *result=NULL;vault_store *store=NULL;
  const char *error="INPUT";jbyteArray out=NULL;
  if(!copy_array(env,id,wallet_id,16,16,NULL) || !copy_path(env,path,owned_path))goto done;
  result=calloc(1,sizeof(*result));if(!result){error="MEMORY";goto done;}
  nd_code directory=nd_open(owned_path,fds);
  if(directory!=ND_OK){error=directory==ND_IO?"IO":"DIRECTORY_POLICY";goto done;}
  vs_code code=vs_open(fds[2],&store);
  if(code!=VS_OK){error=vs_code_name(code);goto done;}
  code=vs_load(store,wallet_id,result);
  if(code!=VS_OK){error=vs_code_name(code);goto done;}
  if(!result->present){error="MISSING";goto done;}
  error=NULL;
done:
  vs_close(store);
  if(nd_close(fds,ND_OK)!=ND_OK && !error)error="IO";
  if(!error && !(*env)->ExceptionCheck(env))out=bytes(env,result->blob.bytes,result->blob.length);
  if(result){vr_clear(result,sizeof(*result));free(result);}
  vr_clear(wallet_id,sizeof(wallet_id));vr_clear(owned_path,sizeof(owned_path));
  if(error)fail(env,error);
  return out;
}
JNIEXPORT jobjectArray JNICALL JNI_FN(nativeParts)(JNIEnv *env,jclass type,jbyteArray blob,jbyteArray id) {
  (void)type;vault_record record;jobjectArray out=NULL;
  if(!parse_owned(env,blob,id,&record)){fail(env,"CONTAINER");goto done;}
  jclass array_class=(*env)->FindClass(env,"[B");if(!array_class)goto done;
  out=(*env)->NewObjectArray(env,3,array_class,NULL);if(!out)goto done;
  const uint8_t *parts[]={record.aad,record.metadata.nonce,record.ciphertext};
  const size_t sizes[]={VAULT_AAD_BYTES,12,record.ciphertext_length};
  for(jsize i=0;i<3;++i) {
    jbyteArray part=bytes(env,parts[i],sizes[i]);if(!part){out=NULL;break;}
    (*env)->SetObjectArrayElement(env,out,i,part);(*env)->DeleteLocalRef(env,part);
    if((*env)->ExceptionCheck(env)){out=NULL;break;}
  }
done:
  vr_clear(&record,sizeof(record));return out;
}
JNIEXPORT jlong JNICALL JNI_FN(nativeBegin)(JNIEnv *env,jclass type) {
  (void)type;uint64_t id=0;nh_code code=nh_begin(&id);
  if(code!=NH_OK)fail(env,nh_code_name(code));return (jlong)id;
}
JNIEXPORT void JNICALL JNI_FN(nativeCancel)(JNIEnv *env,jclass type,jlong id) {
  (void)env;(void)type;if(id>0)(void)nh_cancel((uint64_t)id);
}
typedef struct {JNIEnv *env;jobject operation,authentication;const char *error;} aead_call;
static int unseal_java(void *context,const vault_record *record,uint8_t *plaintext,size_t capacity,size_t *length) {
  aead_call *call=context;JNIEnv *env=call->env;
  int valid=0;jbyteArray result=NULL,aad=NULL,input=NULL;
  jclass type=(*env)->FindClass(env,"com/superfast/walletcustody/AndroidVaultAead");
  if(!type || !call->operation || !(*env)->IsInstanceOf(env,call->operation,type))goto done;
  jmethodID complete=(*env)->GetMethodID(env,type,"completeBound","(Landroid/hardware/biometrics/BiometricPrompt$AuthenticationResult;[B[B)[B");
  if(!complete)goto done;
  aad=bytes(env,record->aad,sizeof(record->aad));
  input=bytes(env,record->ciphertext,record->ciphertext_length);
  if(!aad || !input)goto done;
  result=(jbyteArray)(*env)->CallObjectMethod(env,call->operation,complete,call->authentication,aad,input);
  if((*env)->ExceptionCheck(env))goto done;
  valid=copy_array(env,result,plaintext,0,capacity,length);
done:
  if((*env)->ExceptionCheck(env)) {
    jthrowable exception=(*env)->ExceptionOccurred(env);(*env)->ExceptionClear(env);
    jclass oom=(*env)->FindClass(env,"java/lang/OutOfMemoryError");
    if(oom && (*env)->IsInstanceOf(env,exception,oom))call->error="MEMORY";
    if(exception)(*env)->DeleteLocalRef(env,exception);
    if(oom)(*env)->DeleteLocalRef(env,oom);
    if((*env)->ExceptionCheck(env)){(*env)->ExceptionClear(env);call->error="MEMORY";valid=0;}
  }
  wipe_java(env,result);
  wipe_java(env,aad);wipe_java(env,input);
  if(result)(*env)->DeleteLocalRef(env,result);
  if(aad)(*env)->DeleteLocalRef(env,aad);
  if(input)(*env)->DeleteLocalRef(env,input);
  if(type)(*env)->DeleteLocalRef(env,type);
  return valid && !(*env)->ExceptionCheck(env);
}
JNIEXPORT jbyteArray JNICALL JNI_FN(nativeVerify)(JNIEnv *env,jclass type,jlong id,jbyteArray wallet_id,
    jbyteArray blob,jobject operation,jobject authenticated) {
  (void)type;vault_blob owned;uint8_t expected[16]={0},packed[121]={0};nr_identity identity;
  vr_clear(&owned,sizeof(owned));vr_clear(&identity,sizeof(identity));jbyteArray out=NULL;
  nh_code code=NH_INPUT;aead_call call={env,operation,authenticated,NULL};
  if(id<=0 || !copy_array(env,wallet_id,expected,16,16,NULL) ||
      !copy_array(env,blob,owned.bytes,0,sizeof(owned.bytes),&owned.length))goto done;
  code=nh_verify_cipher((uint64_t)id,expected,owned.bytes,owned.length,unseal_java,&call,&identity);
  if(code!=NH_OK)goto done;
  pack_identity(&identity,packed);
  out=bytes(env,packed,sizeof(packed));
done:
  if(id>0)(void)nh_cancel((uint64_t)id);
  vr_clear(&owned,sizeof(owned));vr_clear(&identity,sizeof(identity));vr_clear(expected,sizeof(expected));vr_clear(packed,sizeof(packed));
  if(code!=NH_OK)fail(env,call.error?call.error:nh_code_name(code));
  return out;
}
JNIEXPORT jobject JNICALL JNI_FN(nativePrepareDraft)(JNIEnv *env,jclass type,jlong id) {
  (void)type;nh_draft_info info;uint8_t packed[121]={0};jobject result=NULL;
  vr_clear(&info,sizeof(info));nh_code code=id>0?nh_draft_prepare_existing((uint64_t)id,&info):NH_INPUT;
  if(code!=NH_OK){fail(env,nh_code_name(code));goto done;}
  jclass plan=(*env)->FindClass(env,"com/superfast/walletcustody/NativeVaultHost$DraftPlan");
  if(!plan)goto done;
  jmethodID constructor=(*env)->GetMethodID(env,plan,"<init>","(J[B[B)V");if(!constructor)goto done;
  pack_identity(&info.identity,packed);
  jbyteArray wallet=bytes(env,info.wallet_id,16),identity=bytes(env,packed,sizeof(packed));
  if(!wallet || !identity)goto done;
  result=(*env)->NewObject(env,plan,constructor,(jlong)info.id,wallet,identity);
done:
  if((!result || (*env)->ExceptionCheck(env)) && id>0)(void)nh_cancel((uint64_t)id);
  vr_clear(&info,sizeof(info));vr_clear(packed,sizeof(packed));return result;
}
JNIEXPORT jint JNICALL JNI_FN(nativeBindDraft)(JNIEnv *env,jclass type,jlong id,jbyteArray nonce) {
  (void)type;uint8_t owned[12]={0},aad[VAULT_AAD_BYTES]={0};nh_code code=NH_INPUT;
  if(id>0 && copy_array(env,nonce,owned,12,12,NULL))code=nh_draft_bind((uint64_t)id,owned,12,aad);
  else if(id>0)(void)nh_cancel((uint64_t)id);
  vr_clear(owned,sizeof(owned));vr_clear(aad,sizeof(aad));return (jint)code;
}
static int seal_java(void *context,const vault_metadata *metadata,const uint8_t *plain,size_t length,vault_blob *out) {
  aead_call *call=context;JNIEnv *env=call->env;
  uint8_t dummy[VR_MAX_PAYLOAD+16]={0},cipher[VR_MAX_PAYLOAD+16]={0};vault_blob header;
  int valid=0;jbyteArray aad=NULL,payload=NULL,result=NULL;size_t n=0;
  vr_clear(&header,sizeof(header));
  if(length>VR_MAX_PAYLOAD || vault_encode(metadata,dummy,length+16,vault_default_limits(),&header)!=VAULT_OK)goto done;
  jclass type=(*env)->FindClass(env,"com/superfast/walletcustody/AndroidVaultKeys$PreparedOperation");
  if(!type || !call->operation || !(*env)->IsInstanceOf(env,call->operation,type))goto done;
  jmethodID complete=(*env)->GetMethodID(env,type,"completeEncryptBound","(Landroid/hardware/biometrics/BiometricPrompt$AuthenticationResult;[B[B)[B");
  if(!complete)goto done;
  aad=bytes(env,header.bytes,VAULT_AAD_BYTES);payload=bytes(env,plain,length);
  if(!aad||!payload)goto done;
  result=(jbyteArray)(*env)->CallObjectMethod(env,call->operation,complete,call->authentication,aad,payload);
  if((*env)->ExceptionCheck(env))goto done;
  if(!copy_array(env,result,cipher,length+16,sizeof(cipher),&n))goto done;
  valid=vault_encode(metadata,cipher,n,vault_default_limits(),out)==VAULT_OK;
done:
  collect_exception(env,&call->error);
  wipe_java(env,payload);wipe_java(env,aad);wipe_java(env,result);
  if(payload)(*env)->DeleteLocalRef(env,payload);if(aad)(*env)->DeleteLocalRef(env,aad);if(result)(*env)->DeleteLocalRef(env,result);
  vr_clear(dummy,sizeof(dummy));vr_clear(cipher,sizeof(cipher));vr_clear(&header,sizeof(header));
  return valid && !(*env)->ExceptionCheck(env);
}
JNIEXPORT jint JNICALL JNI_FN(nativePublishDraft)(JNIEnv *env,jclass type,jstring path,jlong id,jobject operation,jobject authenticated) {
  (void)type;char owned_path[4097]={0};int fds[3]={-1,-1,-1};np_result result;
  nh_code code=NH_INPUT;aead_call call={env,operation,authenticated,NULL};vr_clear(&result,sizeof(result));
  if(id<=0 || !copy_path(env,path,owned_path))goto done;
  nd_code directory=nd_open(owned_path,fds);
  if(directory!=ND_OK){code=NH_STORAGE;goto done;}
  code=nh_draft_publish((uint64_t)id,fds[2],seal_java,&call,&result);
  if(call.error && result.outcome==NP_NONE)code=NH_MEMORY;
done:
  if(nd_close(fds,ND_OK)!=ND_OK) {
    if(result.outcome==NP_DURABLE){result.outcome=NP_DURABLE_REVOKED;code=NH_STORAGE;}
    else if(result.outcome==NP_NONE)code=NH_STORAGE;
  }
  if(id>0)(void)nh_cancel((uint64_t)id);
  jint status=(jint)(((unsigned)result.outcome<<8)|(unsigned)code);
  vr_clear(&result,sizeof(result));vr_clear(owned_path,sizeof(owned_path));return status;
}

/* These entries belong solely to the unexported protected native Activity's
 * private controller. There is no RN registration or public confirmation API. */
#define OWNER_FN(name) Java_com_superfast_walletcustody_NativeCustodyOwner_##name
JNIEXPORT jlong JNICALL OWNER_FN(nativeBegin)(JNIEnv *env,jclass type,jint purpose) {
  (void)type;uint64_t id=0;nh_code code=nh_owner_begin((unsigned)purpose,&id);
  if(code!=NH_OK)fail(env,nh_code_name(code));return(jlong)id;
}
JNIEXPORT void JNICALL OWNER_FN(nativeCancel)(JNIEnv *env,jclass type,jlong id){(void)env;(void)type;if(id>0)(void)nh_cancel((uint64_t)id);}
JNIEXPORT jint JNICALL OWNER_FN(nativeCheck)(JNIEnv *env,jclass type,jlong id){(void)env;(void)type;return id>0?nh_owner_check((uint64_t)id):NH_HANDLE;}
static jbyteArray owner_plan(JNIEnv *env,nh_code code,nh_draft_info *info) {
  uint8_t packed[137]={0};jbyteArray out=NULL;
  if(code!=NH_OK){fail(env,nh_code_name(code));goto done;}
  memcpy(packed,info->wallet_id,16);pack_identity(&info->identity,packed+16);out=bytes(env,packed,sizeof(packed));
done:
  if(!out&&info->id)(void)nh_cancel(info->id);vr_clear(packed,sizeof(packed));vr_clear(info,sizeof(*info));return out;
}
JNIEXPORT jbyteArray JNICALL OWNER_FN(nativeGenerate)(JNIEnv *env,jclass type,jlong id) {
  (void)type;nh_draft_info info;vr_clear(&info,sizeof(info));nh_code code=nh_owner_generate((uint64_t)id,&info);return owner_plan(env,code,&info);
}
JNIEXPORT jbyteArray JNICALL JNI_FN(nativeOwnedPlan)(JNIEnv *env,jclass type,jlong id) {
  (void)type;nh_draft_info info;vr_clear(&info,sizeof(info));nh_code code=nh_owner_public_plan((uint64_t)id,&info);return owner_plan(env,code,&info);
}
JNIEXPORT jbyteArray JNICALL OWNER_FN(nativeImport)(JNIEnv *env,jclass type,jlong id,jbyteArray words,jbyteArray pass,jlong index) {
  (void)type;uint8_t m[1024]={0},p[1024]={0};size_t ml=0,pl=0;nh_draft_info info;vr_clear(&info,sizeof(info));nh_code code=NH_INPUT;
  if(id>0&&index>=0&&index<2147483648LL&&copy_array(env,words,m,0,sizeof(m),&ml)&&copy_array(env,pass,p,0,sizeof(p),&pl))
    code=nh_owner_import((uint64_t)id,m,ml,p,pl,(uint32_t)index,&info);
  if(code!=NH_OK&&id>0)(void)nh_cancel((uint64_t)id);
  wipe_java(env,words);wipe_java(env,pass);vr_clear(m,sizeof(m));vr_clear(p,sizeof(p));return owner_plan(env,code,&info);
}
typedef struct{JNIEnv *env;jobject owner;jlong id;const char *error;} owner_display;
static int present_words(void *context,const uint8_t *words,size_t length) {
  owner_display *d=context;JNIEnv *env=d->env;int valid=0;jbyteArray text=NULL;jclass type=NULL;
  text=bytes(env,words,length);if(!text||(*env)->ExceptionCheck(env))goto done;
  type=(*env)->GetObjectClass(env,d->owner);if(!type||(*env)->ExceptionCheck(env))goto done;
  jmethodID accept=(*env)->GetMethodID(env,type,"acceptBackup","(J[B)Z");if(!accept)goto done;
  valid=(*env)->CallBooleanMethod(env,d->owner,accept,d->id,text);
done:
  if((*env)->ExceptionCheck(env))valid=0;
  collect_exception(env,&d->error); // Clear callback exception before any cleanup JNI call.
  wipe_java(env,text);
  if((*env)->ExceptionCheck(env))valid=0;
  collect_exception(env,&d->error); // Cleanup failure also cannot become success.
  if(text)(*env)->DeleteLocalRef(env,text);if(type)(*env)->DeleteLocalRef(env,type);
  return valid&&!d->error&&!(*env)->ExceptionCheck(env);
}
JNIEXPORT jint JNICALL OWNER_FN(nativeShow)(JNIEnv *env,jobject owner,jlong id){owner_display d={env,owner,id,NULL};nh_code code=nh_owner_show_backup((uint64_t)id,present_words,&d);return d.error&&code==NH_INPUT?NH_MEMORY:code;}
JNIEXPORT jintArray JNICALL OWNER_FN(nativeHide)(JNIEnv *env,jclass type,jlong id){
  (void)type;unsigned positions[3]={0};nh_code code=nh_owner_hide_backup((uint64_t)id,positions);if(code!=NH_OK){fail(env,nh_code_name(code));return NULL;}
  jint values[3]={(jint)positions[0]+1,(jint)positions[1]+1,(jint)positions[2]+1};jintArray out=(*env)->NewIntArray(env,3);if(out)(*env)->SetIntArrayRegion(env,out,0,3,values);return out;
}
JNIEXPORT jint JNICALL OWNER_FN(nativeVerifyBackup)(JNIEnv *env,jclass type,jlong id,jbyteArray text){
  (void)type;uint8_t owned[32]={0};size_t n=0;nh_code code=NH_INPUT;
  if(copy_array(env,text,owned,0,sizeof(owned),&n))code=nh_owner_verify_backup((uint64_t)id,owned,n);else if(id>0)(void)nh_cancel((uint64_t)id);
  wipe_java(env,text);vr_clear(owned,sizeof(owned));return code;
}
JNIEXPORT jint JNICALL OWNER_FN(nativeArm)(JNIEnv *env,jclass type,jlong id){(void)env;(void)type;return nh_owner_arm((uint64_t)id);}
