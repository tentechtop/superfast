#include <jni.h>
#include "custody_host.h"
#include "custody_directory.h"
#include <stdlib.h>
#include <string.h>

#define JNI_FN(name) Java_com_superfast_walletcustody_NativeVaultHost_##name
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
  if(!path || !copy_array(env,id,wallet_id,16,16,NULL))goto done;
  jsize length=(*env)->GetStringLength(env,path);
  if(length<2 || length>4096)goto done;
  const jchar *chars=(*env)->GetStringChars(env,path,NULL);
  if(!chars)goto done;
  int valid=1;
  for(jsize i=0;i<length;++i) {
    if(chars[i]<0x20 || chars[i]>0x7e){valid=0;break;}
    owned_path[i]=(char)chars[i];
  }
  (*env)->ReleaseStringChars(env,path,chars);
  if(!valid)goto done;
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
  memcpy(packed,identity.profile_digest,32);
  for(unsigned i=0;i<4;++i)packed[32+i]=(uint8_t)(identity.account_index>>(i*8));
  memcpy(packed+36,identity.public_key,65);memcpy(packed+101,identity.address,20);
  out=bytes(env,packed,sizeof(packed));
done:
  if(id>0)(void)nh_cancel((uint64_t)id);
  vr_clear(&owned,sizeof(owned));vr_clear(&identity,sizeof(identity));vr_clear(expected,sizeof(expected));vr_clear(packed,sizeof(packed));
  if(code!=NH_OK)fail(env,call.error?call.error:nh_code_name(code));
  return out;
}
