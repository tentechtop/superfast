cmake_minimum_required(VERSION 3.22)
project(superfast_custody_observation_jni_fix LANGUAGES C)
if(NOT DEFINED SUPERFAST_ROOT OR NOT DEFINED ORIGINAL_ABI_DIR)
  message(FATAL_ERROR "Fixed original007 archive locations required")
endif()
add_library(superfast_custody_observation SHARED "${SUPERFAST_ROOT}/native/wallet-custody/observation/observation_jni.c")
target_include_directories(superfast_custody_observation PRIVATE
  "${SUPERFAST_ROOT}/native/wallet-custody/observation"
  "${SUPERFAST_ROOT}/native/wallet-custody/host"
  "${SUPERFAST_ROOT}/native/wallet-custody/recovery"
  "${SUPERFAST_ROOT}/native/wallet-custody/payload"
  "${SUPERFAST_ROOT}/native/wallet-custody/store"
  "${SUPERFAST_ROOT}/native/wallet-task-journal"
  "${SUPERFAST_ROOT}/tests/native/vault-envelope")
# Reuse the exact original007 archives. Only this JNI translation unit is built.
target_link_libraries(superfast_custody_observation PRIVATE "-Wl,--start-group"
  "${ORIGINAL_ABI_DIR}/libcustody_observation.a"
  "${ORIGINAL_ABI_DIR}/host/libcustody_storage.a"
  "${ORIGINAL_ABI_DIR}/host/recovery/libsuperfast_recovery_provider.a"
  "${ORIGINAL_ABI_DIR}/host/recovery/libnr_primitives.a"
  "${ORIGINAL_ABI_DIR}/host/recovery/secp-build/lib/libsecp256k1.a"
  "-Wl,--end-group")
set_target_properties(superfast_custody_observation PROPERTIES C_STANDARD 11 C_STANDARD_REQUIRED YES C_EXTENSIONS NO)
target_compile_options(superfast_custody_observation PRIVATE -Wall -Wextra -Werror)
target_link_options(superfast_custody_observation PRIVATE "-Wl,-z,max-page-size=16384")
