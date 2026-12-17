#include "custody_host.h"
#include <mbedtls/gcm.h>
#include <string.h>

static const unsigned char key[32]={
  0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,
  0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42,0x42};
int public_unseal(void *context,const vault_record *r,uint8_t *out,size_t capacity,size_t *length) {
  (void)context;
  mbedtls_gcm_context gcm;mbedtls_gcm_init(&gcm);
  size_t n=r->ciphertext_length-16;
  int good=n<=capacity && mbedtls_gcm_setkey(&gcm,MBEDTLS_CIPHER_ID_AES,key,256)==0 &&
    mbedtls_gcm_auth_decrypt(&gcm,n,r->metadata.nonce,12,r->aad,165,r->ciphertext+n,16,r->ciphertext,out)==0;
  mbedtls_gcm_free(&gcm);
  if(good)*length=n;else vr_clear(out,capacity);
  return good;
}
int public_seal(void *context,const vault_metadata *metadata,const uint8_t *plain,size_t n,vault_blob *out) {
  (void)context;
  vault_metadata owned=*metadata;uint8_t cipher[VR_MAX_PAYLOAD+16]={0};
  vault_blob header;mbedtls_gcm_context gcm;mbedtls_gcm_init(&gcm);
  // This known test key/nonce adapter never enters a production target.
  memset(owned.nonce,0x31,sizeof(owned.nonce));
  int good=n<=VR_MAX_PAYLOAD && vault_encode(&owned,cipher,n+16,vault_default_limits(),&header)==VAULT_OK &&
    mbedtls_gcm_setkey(&gcm,MBEDTLS_CIPHER_ID_AES,key,256)==0 &&
    mbedtls_gcm_crypt_and_tag(&gcm,MBEDTLS_GCM_ENCRYPT,n,owned.nonce,12,header.bytes,165,plain,cipher,16,cipher+n)==0 &&
    vault_encode(&owned,cipher,n+16,vault_default_limits(),out)==VAULT_OK;
  mbedtls_gcm_free(&gcm);vr_clear(cipher,sizeof(cipher));vr_clear(&header,sizeof(header));vr_clear(&owned,sizeof(owned));
  return good;
}
