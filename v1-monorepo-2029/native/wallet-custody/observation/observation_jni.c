#include <jni.h>
#include "creation_observation.h"
#include <string.h>
#include <unistd.h>
static void put(uint8_t *p,uint64_t v,unsigned n){for(unsigned i=0;i<n;++i)p[i]=(uint8_t)(v>>(8*i));}
typedef struct{JNIEnv *env;jobject adapter;} key_call;
static int keys(void *context,const uint8_t *wallet,co_key_facts *out){
  key_call *call=context;JNIEnv *env=call->env;jbyteArray id=NULL;jlongArray result=NULL;jclass type=NULL;int valid=0;
  if((*env)->ExceptionCheck(env))goto done;
  type=(*env)->GetObjectClass(env,call->adapter);
  if((*env)->ExceptionCheck(env)||!type)goto done;
  if(wallet){
    id=(*env)->NewByteArray(env,16);
    if((*env)->ExceptionCheck(env)||!id)goto done;
    (*env)->SetByteArrayRegion(env,id,0,16,(const jbyte*)wallet);
    if((*env)->ExceptionCheck(env))goto done;
  }
  jmethodID method=(*env)->GetMethodID(env,type,"keyFacts","([B)[J");
  if((*env)->ExceptionCheck(env)||!method)goto done;
  result=(jlongArray)(*env)->CallObjectMethod(env,call->adapter,method,id);
  if((*env)->ExceptionCheck(env)||!result)goto done;
  jsize length=(*env)->GetArrayLength(env,result);
  if((*env)->ExceptionCheck(env)||length!=2)goto done;
  jlong values[2];(*env)->GetLongArrayRegion(env,result,0,2,values);
  if(!(*env)->ExceptionCheck(env)&&(values[0]==0||values[0]==1)&&values[1]>=0){out->known_key_exists=(int)values[0];out->unowned_keys=(uint64_t)values[1];valid=1;}
done:
  if(id)(*env)->DeleteLocalRef(env,id);if(result)(*env)->DeleteLocalRef(env,result);if(type)(*env)->DeleteLocalRef(env,type);return valid;
}
JNIEXPORT jbyteArray JNICALL Java_com_superfast_walletcustody_CustodyObservation_nativeObserve(JNIEnv *env,jobject self,jstring path){
  char owned[4097]={0};co_view view;memset(&view,0,sizeof(view));view.responsibility=CO_RECORD_UNKNOWN;view.needs_observation=1;
  co_code code=CO_POLICY;uint8_t result[232]={0};int fd=-1;key_call callback={env,self};
  if(!path)goto done;jsize n=(*env)->GetStringLength(env,path);if(n<2||n>4096)goto done;
  const jchar *chars=(*env)->GetStringChars(env,path,NULL);if(!chars)goto done;int valid=1;
  for(jsize i=0;i<n;++i)if(chars[i]<0x20||chars[i]>0x7e){valid=0;break;}else owned[i]=(char)chars[i];
  (*env)->ReleaseStringChars(env,path,chars);if(!valid)goto done;
  fd=co_open_context_no_backup(owned);if(fd<0)goto done;code=co_observe(fd,keys,&callback,&view);
done:
  if(fd>=0&&close(fd)!=0)code=CO_IO;
  if((*env)->ExceptionCheck(env))return NULL;
  memcpy(result,"COOBS01",7);put(result+8,(uint32_t)code,4);
  unsigned flags=(unsigned)view.directory_present|((unsigned)view.record_present<<1)|((unsigned)view.pending_present<<2)|((unsigned)view.cipher_present<<3)|((unsigned)view.cipher_pending<<4)|((unsigned)view.key_known<<5)|((unsigned)view.key_exists<<6)|((unsigned)view.guard_synchronized<<7)|((unsigned)view.needs_observation<<8);
  put(result+12,flags,4);put(result+16,view.responsibility,4);put(result+20,view.ciphertext,4);put(result+24,view.revision,8);put(result+32,view.unowned_keys,8);put(result+40,view.unowned_files,8);
  if(view.record.stage)(void)co_encode_public(&view.record,result+48);
  jbyteArray output=(*env)->NewByteArray(env,sizeof(result));if(output)(*env)->SetByteArrayRegion(env,output,0,sizeof(result),(const jbyte*)result);
  vr_clear(owned,sizeof(owned));vr_clear(&view,sizeof(view));vr_clear(result,sizeof(result));return output;
}
