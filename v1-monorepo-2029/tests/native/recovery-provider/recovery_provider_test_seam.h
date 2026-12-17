#ifndef SUPERFAST_RECOVERY_TEST_SEAM_H
#define SUPERFAST_RECOVERY_TEST_SEAM_H
#include "recovery_provider.h"
typedef int (*nr_test_mac)(void *, const uint8_t *, size_t, const uint8_t *, size_t, uint8_t[64]);
nr_code nr_test_derive(const uint8_t seed[64], uint32_t index, const uint8_t blind[32],
                       const atomic_bool *cancelled, uint64_t deadline, nr_identity *out,
                       nr_test_mac mac, void *context);
#endif
