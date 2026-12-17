cmake_minimum_required(VERSION 3.22)
project(superfast_custody_source_repair LANGUAGES C)
if(NOT DEFINED SUPERFAST_ROOT OR NOT DEFINED ORIGINAL_ABI_DIR)
  message(FATAL_ERROR "Fixed source/ABI archive locations required")
endif()
add_library(superfast_wallet_custody_host SHARED "${SUPERFAST_ROOT}/native/wallet-custody/android/jni/custody_host_jni.c")
target_include_directories(superfast_wallet_custody_host PRIVATE
  "${SUPERFAST_ROOT}/native/wallet-custody/host"
  "${SUPERFAST_ROOT}/native/wallet-custody/recovery"
  "${SUPERFAST_ROOT}/native/wallet-custody/payload"
  "${SUPERFAST_ROOT}/native/wallet-custody/store"
  "${SUPERFAST_ROOT}/native/wallet-task-journal"
  "${SUPERFAST_ROOT}/tests/native/vault-envelope")
# Exact unchanged006 production archives. Only current JNI is compiled here;
# no prior native/Java consumer, dynamic class transform or test is executed.
target_link_libraries(superfast_wallet_custody_host PRIVATE "-Wl,--start-group"
  "${ORIGINAL_ABI_DIR}/libcustody_host.a"
  "${ORIGINAL_ABI_DIR}/libcustody_storage.a"
  "${ORIGINAL_ABI_DIR}/recovery/libsuperfast_recovery_provider.a"
  "${ORIGINAL_ABI_DIR}/recovery/libnr_primitives.a"
  "${ORIGINAL_ABI_DIR}/recovery/secp-build/lib/libsecp256k1.a"
  "-Wl,--end-group")
set_target_properties(superfast_wallet_custody_host PROPERTIES C_STANDARD 11 C_STANDARD_REQUIRED YES C_EXTENSIONS NO)
target_compile_options(superfast_wallet_custody_host PRIVATE -Wall -Wextra -Werror)
target_link_options(superfast_wallet_custody_host PRIVATE "-Wl,-z,max-page-size=16384")
