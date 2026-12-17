#include "recovery_full.h"
#include "nrf_english.h"
#include <mbedtls/pkcs5.h>
#include <mbedtls/sha256.h>
#include <string.h>
#include <utf8proc.h>
#ifdef NR_PUBLIC_TEST
#include "recovery_full_test_seam.h"
#endif

typedef struct { uint8_t bytes[1024]; size_t length; } text_buffer;
typedef struct {
  const atomic_bool *cancelled;
  uint64_t deadline;
#ifdef NR_PUBLIC_TEST
  nrf_test_phase phase;
  void *phase_context;
#endif
} control;
static control controls(const atomic_bool *cancelled, uint64_t deadline) {
  control c; memset(&c,0,sizeof(c)); c.cancelled=cancelled; c.deadline=deadline; return c;
}
static nrf_code check(const control *c, unsigned phase) {
  uint64_t now;
#ifdef NR_PUBLIC_TEST
  if(c->phase!=NULL) c->phase(c->phase_context,phase);
#else
  (void)phase;
#endif
  if(c->cancelled==NULL) return NRF_NULL;
  if(atomic_load_explicit(c->cancelled,memory_order_acquire)) return NRF_CANCELLED;
  if(!nr_monotonic_ms(&now)) return NRF_CLOCK;
  return now>=c->deadline?NRF_EXPIRED:NRF_OK;
}
static nrf_code valid_limits(nrf_limits limits) {
  return limits.mnemonic_bytes>=1 && limits.mnemonic_bytes<=1024 &&
    limits.passphrase_bytes>=1 && limits.passphrase_bytes<=1024?NRF_OK:NRF_LIMIT_CONFIG;
}
static int valid_utf8(const uint8_t *raw,size_t length) {
  size_t position=0;
  while(position<length) {
    utf8proc_int32_t cp;
    utf8proc_ssize_t count=utf8proc_iterate(raw+position,(utf8proc_ssize_t)(length-position),&cp);
    if(count<=0 || cp==0) return 0;
    position+=(size_t)count;
  }
  return 1;
}
static nrf_code normalize(const uint8_t *raw,size_t length,size_t maximum,
                           const control *c,text_buffer *out) {
  utf8proc_int32_t codepoints[1024];
  utf8proc_int32_t parts[32];
  uint8_t unit[4]={0};
  utf8proc_ssize_t count;
  size_t i,offset=0,needed=0,normalized_bytes=0;
  nrf_code code;
  vr_clear(out,sizeof(*out)); vr_clear(codepoints,sizeof(codepoints));vr_clear(parts,sizeof(parts));
  code=check(c,0); if(code!=NRF_OK) goto done;
  if(strcmp(utf8proc_unicode_version(),"15.0.0")!=0) {code=NRF_PROVIDER;goto done;}
  if(length>maximum) {code=NRF_LIMIT_INPUT;goto done;}
  if((raw==NULL && length!=0) || !valid_utf8(raw,length)) {code=NRF_TEXT_ENCODING;goto done;}
  /* Preflight each scalar into real bounded storage. Unicode15's largest
   * compatibility decomposition has 18 scalars; 32 is deliberately larger.
   * This avoids asking old utf8proc to walk a full-text undersized buffer (or
   * NULL sizing buffer), even on inputs whose expansion exceeds our limit. */
  while(offset<length) {
    utf8proc_int32_t cp;utf8proc_ssize_t bytes,n,j;
    code=check(c,0);if(code!=NRF_OK)goto done;
    bytes=utf8proc_iterate(raw+offset,(utf8proc_ssize_t)(length-offset),&cp);
    if(bytes<=0){code=NRF_TEXT_ENCODING;goto done;}
    n=utf8proc_decompose_char(cp,parts,32,
      (utf8proc_option_t)(UTF8PROC_STABLE|UTF8PROC_DECOMPOSE|UTF8PROC_COMPAT),NULL);
    if(n<0||n>32){code=NRF_PROVIDER;goto done;}
    for(j=0;j<n;++j) {
      utf8proc_ssize_t encoded=utf8proc_encode_char(parts[j],unit);
      if(encoded<=0){code=NRF_PROVIDER;goto done;}
      if((size_t)encoded>maximum-normalized_bytes){code=NRF_LIMIT_NORMALIZED;goto done;}
      normalized_bytes+=(size_t)encoded;
    }
    needed+=(size_t)n;offset+=(size_t)bytes;
  }
  /* No NULLTERM, IGNORE, STRIP, CASEFOLD, COMPOSE or CHARBOUND options. Explicit
   * CGJ remains; no stream-safe CGJ is inserted. Caller-owned fixed buffers. */
  count=utf8proc_decompose(length==0?(const uint8_t *)"":raw,(utf8proc_ssize_t)length,
    codepoints,1024,(utf8proc_option_t)(UTF8PROC_STABLE|UTF8PROC_DECOMPOSE|UTF8PROC_COMPAT));
  if(count<0) {code=NRF_TEXT_ENCODING;goto done;}
  if(count>1024 || (size_t)count!=needed) {code=NRF_PROVIDER;goto done;}
  for(i=0;i<(size_t)count;++i) {
    uint8_t encoded[4]={0};
    utf8proc_ssize_t n;
    code=check(c,0); if(code!=NRF_OK) {vr_clear(encoded,sizeof(encoded));goto done;}
    n=utf8proc_encode_char(codepoints[i],encoded);
    if(n<=0 || codepoints[i]==0) {code=NRF_TEXT_ENCODING;vr_clear(encoded,sizeof(encoded));goto done;}
    if((size_t)n>maximum-out->length) {code=NRF_LIMIT_NORMALIZED;vr_clear(encoded,sizeof(encoded));goto done;}
    memcpy(out->bytes+out->length,encoded,(size_t)n);out->length+=(size_t)n;
    vr_clear(encoded,sizeof(encoded));
  }
  code=check(c,0);
done:
  vr_clear(codepoints,sizeof(codepoints));
  vr_clear(parts,sizeof(parts));vr_clear(unit,sizeof(unit));
  if(code!=NRF_OK) vr_clear(out,sizeof(*out));
  return code;
}
static int word_index(const uint8_t *word,size_t length) {
  size_t lo=0,hi=2048;
  while(lo<hi) {
    size_t mid=lo+(hi-lo)/2,n=strlen(nrf_words[mid]),minimum=n<length?n:length;
    int order=memcmp(nrf_words[mid],word,minimum);
    if(order==0) order=n<length?-1:n>length?1:0;
    if(order<0) lo=mid+1; else hi=mid;
  }
  return lo<2048 && strlen(nrf_words[lo])==length && memcmp(nrf_words[lo],word,length)==0?(int)lo:-1;
}
static nrf_code decode_mnemonic(const text_buffer *text,uint8_t entropy[32],size_t *entropy_length) {
  size_t i,words=1,start=0,bit=0;
  uint8_t packed[33]={0},digest[32]={0},mask;
  nrf_code code=NRF_MNEMONIC_FORMAT;
  vr_clear(entropy,32);*entropy_length=0;
  if(text->length==0 || text->bytes[0]==' ' || text->bytes[text->length-1]==' ') goto done;
  for(i=0;i<text->length;++i) {
    if(text->bytes[i]==' ') {if(i>0 && text->bytes[i-1]==' ') goto done;++words;}
    else if(text->bytes[i]<'a' || text->bytes[i]>'z') goto done;
  }
  code=NRF_MNEMONIC_COUNT;
  if(words<12 || words>24 || words%3!=0) goto done;
  code=NRF_MNEMONIC_WORD;
  for(i=0;i<=text->length;++i) if(i==text->length || text->bytes[i]==' ') {
    int index=word_index(text->bytes+start,i-start),shift;
    if(index<0) goto done;
    for(shift=10;shift>=0;--shift) {packed[bit/8]|=(uint8_t)(((unsigned)index>>shift)&1)<<(7-bit%8);++bit;}
    start=i+1;
  }
  *entropy_length=words*4/3;
  code=NRF_PROVIDER;
  if(mbedtls_sha256(packed,*entropy_length,digest,0)!=0) goto done;
  mask=(uint8_t)(0xffu<<(8-*entropy_length/4));
  code=NRF_MNEMONIC_CHECKSUM;
  if((packed[*entropy_length]&mask)!=(digest[0]&mask)) goto done;
  memcpy(entropy,packed,*entropy_length);code=NRF_OK;
done:
  vr_clear(packed,sizeof(packed));vr_clear(digest,sizeof(digest));
  if(code!=NRF_OK) {vr_clear(entropy,32);*entropy_length=0;}
  return code;
}
static int entropy_size(size_t n) {return n==16 || n==20 || n==24 || n==28 || n==32;}
static nrf_code encode_mnemonic(const vr_material *material,text_buffer *text) {
  uint8_t packed[33]={0},digest[32]={0};
  size_t bit=0,total=material->entropy_length*8+material->entropy_length/4;
  nrf_code code=NRF_PROVIDER;
  vr_clear(text,sizeof(*text));
  if(mbedtls_sha256(material->entropy,material->entropy_length,digest,0)!=0) goto done;
  memcpy(packed,material->entropy,material->entropy_length);packed[material->entropy_length]=digest[0];
  while(bit<total) {
    unsigned index=0,j;size_t n;
    for(j=0;j<11;++j) {index=(index<<1)|((packed[bit/8]>>(7-bit%8))&1);++bit;}
    n=strlen(nrf_words[index]);
    if(text->length!=0) {if(text->length==sizeof(text->bytes))goto done;text->bytes[text->length++]=' ';}
    if(n>sizeof(text->bytes)-text->length) goto done;
    memcpy(text->bytes+text->length,nrf_words[index],n);text->length+=n;
  }
  code=NRF_OK;
done:
  vr_clear(packed,sizeof(packed));vr_clear(digest,sizeof(digest));
  if(code!=NRF_OK) vr_clear(text,sizeof(*text));return code;
}
nrf_code nrf_with_mnemonic(const vr_material *material,const atomic_bool *cancelled,uint64_t deadline,
    nrf_mnemonic_consumer consumer,void *context) {
  text_buffer text;control c=controls(cancelled,deadline);nrf_code code=check(&c,0);
  vr_clear(&text,sizeof(text));
  if(code!=NRF_OK)goto done;
  if(!material||!consumer){code=NRF_NULL;goto done;}
  if(!entropy_size(material->entropy_length)){code=NRF_ENTROPY;goto done;}
  code=encode_mnemonic(material,&text);if(code!=NRF_OK)goto done;
  if(!consumer(context,text.bytes,text.length)){code=NRF_PROVIDER;goto done;}
  code=check(&c,0);
done:
  vr_clear(&text,sizeof(text));return code;
}
static nrf_code import(const uint8_t *mnemonic,size_t ml,const uint8_t *passphrase,size_t pl,
                        uint32_t index,nrf_limits limits,const control *c,vr_material *out) {
  uint8_t owned_m[1024]={0},owned_p[1024]={0};
  text_buffer normal_m,normal_p;
  vr_material material;
  nrf_code code=NRF_NULL;
  vr_clear(&normal_m,sizeof(normal_m));vr_clear(&normal_p,sizeof(normal_p));vr_clear(&material,sizeof(material));
  if(out==NULL) goto done;vr_clear(out,sizeof(*out));
  if((mnemonic==NULL && ml!=0)||(passphrase==NULL && pl!=0)||c->cancelled==NULL) goto done;
  code=valid_limits(limits);if(code!=NRF_OK) goto done;
  code=NRF_LIMIT_INPUT;if(ml>limits.mnemonic_bytes || pl>limits.passphrase_bytes) goto done;
  if(ml)memcpy(owned_m,mnemonic,ml);if(pl)memcpy(owned_p,passphrase,pl);
  code=check(c,1);if(code!=NRF_OK) goto done;
  code=NRF_TEXT_ENCODING;if(!valid_utf8(owned_m,ml)||!valid_utf8(owned_p,pl))goto done;
  code=normalize(owned_m,ml,limits.mnemonic_bytes,c,&normal_m);if(code!=NRF_OK)goto done;
  code=normalize(owned_p,pl,limits.passphrase_bytes,c,&normal_p);if(code!=NRF_OK)goto done;
  code=check(c,2);if(code!=NRF_OK)goto done;
  code=decode_mnemonic(&normal_m,material.entropy,&material.entropy_length);if(code!=NRF_OK)goto done;
  code=NRF_INDEX;if(index>=UINT32_C(0x80000000))goto done;
  material.account_index=index;material.passphrase_length=pl;
  memcpy(material.passphrase,owned_p,pl);
  code=check(c,3);if(code!=NRF_OK)goto done;
  memcpy(out,&material,sizeof(material));
done:
  vr_clear(owned_m,sizeof(owned_m));vr_clear(owned_p,sizeof(owned_p));
  vr_clear(&normal_m,sizeof(normal_m));vr_clear(&normal_p,sizeof(normal_p));vr_clear(&material,sizeof(material));
  if(code!=NRF_OK && out!=NULL)vr_clear(out,sizeof(*out));return code;
}
static nrf_code seed(const vr_material *input,nrf_limits limits,const control *c,uint8_t out[64]) {
  vr_material owned;
  text_buffer mnemonic,normal_p;
  uint8_t salt[1032]={0};
  nrf_code code=NRF_NULL;
  vr_clear(&owned,sizeof(owned));vr_clear(&mnemonic,sizeof(mnemonic));vr_clear(&normal_p,sizeof(normal_p));vr_clear(out,64);
  if(input==NULL || c->cancelled==NULL)goto done;
  code=valid_limits(limits);if(code!=NRF_OK)goto done;
  memcpy(&owned,input,sizeof(owned));code=check(c,1);if(code!=NRF_OK)goto done;
  code=NRF_ENTROPY;if(!entropy_size(owned.entropy_length))goto done;
  code=NRF_LIMIT_INPUT;if(owned.passphrase_length>limits.passphrase_bytes)goto done;
  code=NRF_INDEX;if(owned.account_index>=UINT32_C(0x80000000))goto done;
  code=encode_mnemonic(&owned,&mnemonic);if(code!=NRF_OK)goto done;
  code=NRF_LIMIT_NORMALIZED;if(mnemonic.length>limits.mnemonic_bytes)goto done;
  code=normalize(owned.passphrase,owned.passphrase_length,limits.passphrase_bytes,c,&normal_p);if(code!=NRF_OK)goto done;
  memcpy(salt,"mnemonic",8);memcpy(salt+8,normal_p.bytes,normal_p.length);
  code=check(c,4);if(code!=NRF_OK)goto done;
  code=NRF_KDF;
  if(mbedtls_pkcs5_pbkdf2_hmac_ext(MBEDTLS_MD_SHA512,mnemonic.bytes,mnemonic.length,salt,8+normal_p.length,2048,64,out)!=0)goto done;
  code=check(c,5);
done:
  vr_clear(&owned,sizeof(owned));vr_clear(&mnemonic,sizeof(mnemonic));vr_clear(&normal_p,sizeof(normal_p));vr_clear(salt,sizeof(salt));
  if(code!=NRF_OK)vr_clear(out,64);return code;
}
static nrf_code derive_material(const vr_material *material,nrf_limits limits,const uint8_t *blind,
  size_t blind_length,const control *c,nr_identity *out) {
  uint8_t derived_seed[64]={0},owned_blind[32]={0};nr_code result;
  vr_material owned;
  nrf_code code=NRF_NULL;
  vr_clear(&owned,sizeof(owned));
  if(out==NULL)goto done;vr_clear(out,sizeof(*out));
  if(material==NULL || blind==NULL || blind_length!=32)goto done;
  memcpy(&owned,material,sizeof(owned));memcpy(owned_blind,blind,32);
  code=seed(&owned,limits,c,derived_seed);if(code!=NRF_OK)goto done;
  result=nr_derive_public(derived_seed,64,owned.account_index,owned_blind,32,c->cancelled,c->deadline,out);
  code=result==NR_OK?NRF_OK:result==NR_CANCELLED?NRF_CANCELLED:result==NR_EXPIRED?NRF_EXPIRED:result==NR_CLOCK?NRF_CLOCK:NRF_PROVIDER;
  if(code==NRF_OK)code=check(c,6);
done:
  vr_clear(derived_seed,sizeof(derived_seed));vr_clear(owned_blind,sizeof(owned_blind));vr_clear(&owned,sizeof(owned));
  if(code!=NRF_OK && out!=NULL)vr_clear(out,sizeof(*out));return code;
}
nrf_code nrf_import_material(const uint8_t *m,size_t ml,const uint8_t *p,size_t pl,uint32_t index,
  nrf_limits limits,const atomic_bool *cancelled,uint64_t deadline,vr_material *out) {
  control c=controls(cancelled,deadline);return import(m,ml,p,pl,index,limits,&c,out);
}
nrf_code nrf_derive_material(const vr_material *m,nrf_limits limits,const uint8_t *blind,size_t bl,
  const atomic_bool *cancelled,uint64_t deadline,nr_identity *out) {
  control c=controls(cancelled,deadline);return derive_material(m,limits,blind,bl,&c,out);
}
nrf_code nrf_derive_mnemonic(const uint8_t *m,size_t ml,const uint8_t *p,size_t pl,uint32_t index,
  nrf_limits limits,const uint8_t *blind,size_t bl,const atomic_bool *cancelled,uint64_t deadline,nr_identity *out) {
  control c=controls(cancelled,deadline);vr_material material;nrf_code code;
  vr_clear(&material,sizeof(material));if(out==NULL)return NRF_NULL;vr_clear(out,sizeof(*out));
  code=import(m,ml,p,pl,index,limits,&c,&material);
  if(code==NRF_OK)code=derive_material(&material,limits,blind,bl,&c,out);
  vr_clear(&material,sizeof(material));return code;
}
nrf_code nrf_derive_payload(const uint8_t *plain,size_t length,const vault_metadata *metadata,
  nrf_limits limits,const uint8_t *blind,size_t bl,const atomic_bool *cancelled,uint64_t deadline,nr_identity *out) {
  vr_material material;nrf_code code=NRF_NULL;
  vr_clear(&material,sizeof(material));if(out==NULL)return code;vr_clear(out,sizeof(*out));
  if(plain==NULL || metadata==NULL)goto done;
  code=NRF_PAYLOAD;if(vr_decode(plain,length,metadata,&material)!=VR_OK)goto done;
  code=nrf_derive_material(&material,limits,blind,bl,cancelled,deadline,out);
done:vr_clear(&material,sizeof(material));return code;
}
const char *nrf_code_name(nrf_code code) {
  static const char *names[]={"OK","NULL","LIMIT_CONFIG","LIMIT_INPUT","TEXT_ENCODING","LIMIT_NORMALIZED","MNEMONIC_FORMAT","MNEMONIC_COUNT","MNEMONIC_WORD","MNEMONIC_CHECKSUM","INDEX","ENTROPY","CANCELLED","EXPIRED","CLOCK","KDF","PROVIDER","PAYLOAD"};
  return (unsigned)code<sizeof(names)/sizeof(names[0])?names[code]:"UNKNOWN";
}
#ifdef NR_PUBLIC_TEST
nrf_code nrf_test_import(const uint8_t *m,size_t ml,const uint8_t *p,size_t pl,uint32_t index,
  nrf_limits limits,const atomic_bool *cancelled,uint64_t deadline,nrf_test_phase phase,void *context,vr_material *out) {
  control c=controls(cancelled,deadline);c.phase=phase;c.phase_context=context;
  return import(m,ml,p,pl,index,limits,&c,out);
}
nrf_code nrf_test_normalize(const uint8_t *raw,size_t length,size_t maximum,const atomic_bool *cancelled,
  uint64_t deadline,uint8_t out[1024],size_t *out_length) {
  control c=controls(cancelled,deadline);text_buffer text;nrf_code code;
  vr_clear(out,1024);*out_length=0;
  code=maximum>=1 && maximum<=1024?normalize(raw,length,maximum,&c,&text):NRF_LIMIT_CONFIG;
  if(code==NRF_OK){memcpy(out,text.bytes,text.length);*out_length=text.length;}
  vr_clear(&text,sizeof(text));return code;
}
nrf_code nrf_test_seed(const vr_material *m,nrf_limits limits,const atomic_bool *cancelled,uint64_t deadline,
  nrf_test_phase phase,void *context,uint8_t out[64]) {
  control c=controls(cancelled,deadline);c.phase=phase;c.phase_context=context;return seed(m,limits,&c,out);
}
nrf_code nrf_test_material(const vr_material *m,nrf_limits limits,const uint8_t blind[32],
  const atomic_bool *cancelled,uint64_t deadline,nrf_test_phase phase,void *context,nr_identity *out) {
  control c=controls(cancelled,deadline);c.phase=phase;c.phase_context=context;return derive_material(m,limits,blind,32,&c,out);
}
#endif
