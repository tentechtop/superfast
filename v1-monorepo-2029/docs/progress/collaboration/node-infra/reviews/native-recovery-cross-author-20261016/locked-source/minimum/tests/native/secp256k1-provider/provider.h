#ifndef SUPERFAST_NATIVE_SIGNATURE_PROVIDER_H
#define SUPERFAST_NATIVE_SIGNATURE_PROVIDER_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

enum {
  NSP_SCALAR_BYTES = 32,
  NSP_DIGEST_BYTES = 32,
  NSP_BLIND_BYTES = 32,
  NSP_PUBLIC_BYTES = 65,
  NSP_SIGNATURE_BYTES = 65
};

typedef struct nsp_signer nsp_signer;
typedef struct {
  uint8_t bytes[NSP_PUBLIC_BYTES];
} nsp_public_key;
typedef struct {
  uint8_t bytes[NSP_SIGNATURE_BYTES];
} nsp_signature;

typedef enum {
  NSP_OK = 0,
  NSP_NULL_ARGUMENT,
  NSP_LENGTH,
  NSP_KEY_RANGE,
  NSP_ALLOCATION,
  NSP_CONTEXT,
  NSP_PROVIDER,
  NSP_HIGH_S,
  NSP_RECOVERY_ID,
  NSP_SIGNATURE
} nsp_code;

/* Isolated internal crypto API, not a JS/Agent or funds permission interface.
 * Pointers must refer to live module-created objects and actual
 * readable/writable buffers of the stated size. Input/output storage must not
 * overlap. Caller must synchronize lifetime and must not mutate inputs or
 * destroy a signer during a call. Invalid addresses, forged pointers and
 * dangling aliases are ordinary C undefined behavior, not detectable
 * authorization tokens. Create's output slot must not hold another owned
 * signer. Returned failures clear every provided fixed output. Fatal
 * provider-integrity faults abort and are not refusal returns.
 */
nsp_code nsp_signer_create(const uint8_t *scalar, size_t scalar_len,
                           const uint8_t *blind, size_t blind_len,
                           nsp_signer **out);
nsp_code nsp_signer_public(const nsp_signer *signer, nsp_public_key *out);
nsp_code nsp_signer_sign_digest(const nsp_signer *signer, const uint8_t *digest,
                                size_t digest_len, nsp_signature *out);
void nsp_signer_destroy(nsp_signer **signer);
const char *nsp_code_name(nsp_code code);

#ifdef __cplusplus
}
#endif
#endif
