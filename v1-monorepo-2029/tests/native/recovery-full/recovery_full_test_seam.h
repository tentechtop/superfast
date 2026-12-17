#ifndef SUPERFAST_RECOVERY_FULL_TEST_SEAM_H
#define SUPERFAST_RECOVERY_FULL_TEST_SEAM_H
#include "recovery_full.h"
typedef void (*nrf_test_phase)(void *,unsigned);
nrf_code nrf_test_import(const uint8_t *,size_t,const uint8_t *,size_t,uint32_t,nrf_limits,const atomic_bool *,uint64_t,nrf_test_phase,void *,vr_material *);
nrf_code nrf_test_normalize(const uint8_t *,size_t,size_t,const atomic_bool *,uint64_t,uint8_t[1024],size_t *);
nrf_code nrf_test_seed(const vr_material *,nrf_limits,const atomic_bool *,uint64_t,nrf_test_phase,void *,uint8_t[64]);
nrf_code nrf_test_material(const vr_material *,nrf_limits,const uint8_t[32],const atomic_bool *,uint64_t,nrf_test_phase,void *,nr_identity *);
#endif
