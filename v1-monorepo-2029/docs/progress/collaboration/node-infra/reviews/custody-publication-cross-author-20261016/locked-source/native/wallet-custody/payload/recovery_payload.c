#include "recovery_payload.h"
#include <string.h>

/* Filled from the source-bound public descriptor, not from wallet data. */
#include "recovery_profile_digest.h"
static const uint8_t magic[8] = {'S','F','R','E','C','O','V','1'};
void vr_clear(void *memory, size_t length) {
  volatile uint8_t *p = (volatile uint8_t *)memory;
  while (length != 0) { *p++ = 0; --length; }
}
void vr_profile_digest(uint8_t out[32]) { if (out != NULL) memcpy(out, vr_digest, 32); }
static uint32_t u32(const uint8_t *p) { return (uint32_t)p[0] | (uint32_t)p[1]<<8 | (uint32_t)p[2]<<16 | (uint32_t)p[3]<<24; }
static void put32(uint8_t *p, uint32_t v) { size_t n; for (n=0;n<4;n++) p[n]=(uint8_t)(v>>(8*n)); }
static int entropy_length(size_t n) { return n==16 || n==20 || n==24 || n==28 || n==32; }
/* Strict scalar UTF-8, excluding NUL as in the existing recovery contract. */
static int text(const uint8_t *p, size_t n) {
  size_t i=0, count, j; uint32_t value, minimum;
  while (i<n) {
    uint8_t first=p[i++];
    if (first==0) return 0;
    if (first<0x80) continue;
    if (first>=0xc2 && first<=0xdf) { count=1; value=first&31; minimum=0x80; }
    else if (first>=0xe0 && first<=0xef) { count=2; value=first&15; minimum=0x800; }
    else if (first>=0xf0 && first<=0xf4) { count=3; value=first&7; minimum=0x10000; }
    else return 0;
    if (n-i<count) return 0;
    for (j=0;j<count;j++) { uint8_t b=p[i++]; if ((b&0xc0)!=0x80) return 0; value=(value<<6)|(b&63); }
    if (value<minimum || value>0x10ffff || (value>=0xd800 && value<=0xdfff)) return 0;
  }
  return 1;
}
static vr_code context(const vault_metadata *m) {
  if (memcmp(m->profile_digest,vr_digest,32)!=0) return VR_PROFILE;
  if (m->account_index>=UINT32_C(0x80000000)) return VR_INDEX;
  return VR_OK;
}
vr_code vr_encode(const vr_material *m, const vault_metadata *metadata, vr_payload *out) {
  size_t p; vr_code code;
  if (out==NULL) return VR_NULL;
  vr_clear(out,sizeof(*out));
  if (m==NULL || metadata==NULL) return VR_NULL;
  code=context(metadata); if (code!=VR_OK) return code;
  if (m->account_index!=metadata->account_index) return VR_INDEX;
  if (!entropy_length(m->entropy_length)) return VR_ENTROPY;
  if (m->passphrase_length>VR_MAX_PASSPHRASE || !text(m->passphrase,m->passphrase_length)) return VR_PASSPHRASE;
  memcpy(out->bytes,magic,8); out->bytes[8]=1;
  memcpy(out->bytes+10,vr_digest,32); put32(out->bytes+42,m->account_index);
  out->bytes[46]=(uint8_t)m->entropy_length; p=47;
  memcpy(out->bytes+p,m->entropy,m->entropy_length); p+=m->entropy_length;
  out->bytes[p++]=(uint8_t)m->passphrase_length;
  out->bytes[p++]=(uint8_t)(m->passphrase_length>>8);
  memcpy(out->bytes+p,m->passphrase,m->passphrase_length); p+=m->passphrase_length;
  out->length=p; return VR_OK;
}
vr_code vr_decode(const uint8_t *bytes, size_t length, const vault_metadata *metadata, vr_material *out) {
  size_t p, entropy, passphrase; uint32_t index; vr_code code;
  if (out==NULL) return VR_NULL;
  vr_clear(out,sizeof(*out));
  if (bytes==NULL || metadata==NULL) return VR_NULL;
  if (length>VR_MAX_PAYLOAD) return VR_LENGTH;
  code=context(metadata); if (code!=VR_OK) return code;
  if (length<47) return VR_TRUNCATED;
  if (memcmp(bytes,magic,8)!=0) return VR_MAGIC;
  if (bytes[8]!=1 || bytes[9]!=0) return VR_VERSION;
  if (memcmp(bytes+10,vr_digest,32)!=0) return VR_PROFILE;
  index=u32(bytes+42); if (index!=metadata->account_index) return VR_INDEX;
  entropy=bytes[46]; if (!entropy_length(entropy)) return VR_ENTROPY;
  p=47+entropy; if (length<p+2) return VR_TRUNCATED;
  passphrase=(size_t)bytes[p] | (size_t)bytes[p+1]<<8; p+=2;
  if (passphrase>VR_MAX_PASSPHRASE) return VR_PASSPHRASE;
  if (length-p<passphrase) return VR_TRUNCATED;
  if (length-p>passphrase) return VR_TRAILING;
  if (!text(bytes+p,passphrase)) return VR_PASSPHRASE;
  out->account_index=index; out->entropy_length=entropy; out->passphrase_length=passphrase;
  memcpy(out->entropy,bytes+47,entropy); memcpy(out->passphrase,bytes+p,passphrase);
  return VR_OK;
}
const char *vr_code_name(vr_code c) {
  switch(c) {
  case VR_OK:return "OK"; case VR_NULL:return "NULL"; case VR_LENGTH:return "LENGTH";
  case VR_MAGIC:return "MAGIC"; case VR_VERSION:return "VERSION"; case VR_PROFILE:return "PROFILE";
  case VR_INDEX:return "INDEX"; case VR_ENTROPY:return "ENTROPY"; case VR_PASSPHRASE:return "PASSPHRASE";
  case VR_TRUNCATED:return "TRUNCATED"; case VR_TRAILING:return "TRAILING"; default:return "INTERNAL";
  }
}
