cmake_minimum_required(VERSION 3.22)
project(superfast_custody_host VERSION 0.1.0 LANGUAGES C)
get_filename_component(ROOT "${CMAKE_CURRENT_SOURCE_DIR}/../../.." ABSOLUTE)
add_subdirectory("${CMAKE_CURRENT_SOURCE_DIR}/../recovery" recovery)
add_library(custody_storage STATIC custody_directory.c
  "${ROOT}/native/wallet-custody/store/vault_store.c"
  "${ROOT}/native/wallet-task-journal/task_journal.c"
  "${ROOT}/tests/native/vault-envelope/vault.c")
target_include_directories(custody_storage PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}"
  "${ROOT}/native/wallet-custody/store" "${ROOT}/native/wallet-task-journal"
  "${ROOT}/tests/native/vault-envelope")
add_library(custody_host STATIC custody_host.c)
target_link_libraries(custody_host PUBLIC superfast_recovery_provider custody_storage)
target_include_directories(custody_host PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}")
set_target_properties(custody_host custody_storage PROPERTIES POSITION_INDEPENDENT_CODE YES)
# This library is compiled separately; no product registration or APK change.
add_library(superfast_wallet_custody_host SHARED "${ROOT}/native/wallet-custody/android/jni/custody_host_jni.c")
target_link_libraries(superfast_wallet_custody_host PRIVATE custody_host)
target_link_options(superfast_wallet_custody_host PRIVATE "-Wl,-z,max-page-size=16384")
option(NH_BUILD_PUBLIC_TESTS "Only the new host composition consumers" ON)
if(NH_BUILD_PUBLIC_TESTS)
  add_library(nh_test_host STATIC custody_host.c)
  target_compile_definitions(nh_test_host PRIVATE NH_PUBLIC_TEST=1)
  target_link_libraries(nh_test_host PUBLIC superfast_recovery_provider custody_storage)
  target_include_directories(nh_test_host PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}")
  # Public-fixture-only software AES/GCM adapter. It never enters the normal host/JNI library.
  add_library(nh_public_gcm STATIC "${ROOT}/tests/native/custody-host/public_gcm.c" "${MBEDTLS_SOURCE_DIR}/library/aes.c"
    "${MBEDTLS_SOURCE_DIR}/library/gcm.c" "${MBEDTLS_SOURCE_DIR}/library/cipher.c"
    "${MBEDTLS_SOURCE_DIR}/library/cipher_wrap.c" "${MBEDTLS_SOURCE_DIR}/library/constant_time.c"
    "${MBEDTLS_SOURCE_DIR}/library/platform_util.c")
  target_include_directories(nh_public_gcm PRIVATE "${ROOT}/tests/native/custody-host")
  target_include_directories(nh_public_gcm PUBLIC "${MBEDTLS_SOURCE_DIR}/include" "${CMAKE_CURRENT_SOURCE_DIR}"
    "${ROOT}/native/wallet-custody/recovery" "${ROOT}/native/wallet-custody/payload"
    "${ROOT}/native/wallet-custody/store" "${ROOT}/native/wallet-task-journal" "${ROOT}/tests/native/vault-envelope")
  target_compile_definitions(nh_public_gcm PRIVATE MBEDTLS_CONFIG_FILE="public_gcm_config.h")
  add_executable(custody_host_test "${ROOT}/tests/native/custody-host/host_test.c")
  target_include_directories(custody_host_test PRIVATE "${ROOT}/tests/native/custody-host")
  target_link_libraries(custody_host_test PRIVATE nh_test_host nh_public_gcm)
  target_link_options(custody_host_test PRIVATE "-Wl,--wrap=syscall" "-Wl,--wrap=geteuid" "-Wl,--wrap=vr_clear" "-Wl,-z,max-page-size=16384")
  if(NR_STATIC_PUBLIC_TEST)
    target_link_options(custody_host_test PRIVATE -static)
  endif()
  add_executable(custody_publication_test "${ROOT}/tests/native/custody-publication/publication_test.c")
  target_link_libraries(custody_publication_test PRIVATE nh_test_host nh_public_gcm)
  target_link_options(custody_publication_test PRIVATE "-Wl,--wrap=syscall" "-Wl,--wrap=fsync" "-Wl,--wrap=vr_clear" "-Wl,-z,max-page-size=16384")
  if(NR_STATIC_PUBLIC_TEST)
    target_link_options(custody_publication_test PRIVATE -static)
  endif()
  add_executable(custody_publication_compatibility "${ROOT}/tests/native/custody-publication/compatibility_test.c")
  target_link_libraries(custody_publication_compatibility PRIVATE custody_host nh_public_gcm)
  target_link_options(custody_publication_compatibility PRIVATE "-Wl,-z,max-page-size=16384")
  if(NR_STATIC_PUBLIC_TEST)
    target_link_options(custody_publication_compatibility PRIVATE -static)
  endif()
endif()
foreach(target custody_storage custody_host superfast_wallet_custody_host nh_test_host custody_host_test custody_publication_test custody_publication_compatibility)
  if(TARGET ${target})
    set_target_properties(${target} PROPERTIES C_STANDARD 11 C_STANDARD_REQUIRED YES C_EXTENSIONS NO)
    target_compile_options(${target} PRIVATE -Wall -Wextra -Werror)
  endif()
endforeach()
