cmake_minimum_required(VERSION 3.22)
project(superfast_vault_store VERSION 0.1.0 LANGUAGES C)
if(NOT CMAKE_SYSTEM_NAME STREQUAL "Android" OR NOT ANDROID_NATIVE_API_LEVEL STREQUAL "24")
  message(FATAL_ERROR "ANDROID_API24_REQUIRED")
endif()
if(NOT ANDROID_ABI STREQUAL "arm64-v8a" AND NOT ANDROID_ABI STREQUAL "x86_64")
  message(FATAL_ERROR "ANDROID_ABI_UNSUPPORTED")
endif()
get_filename_component(ROOT "${CMAKE_CURRENT_SOURCE_DIR}/../../.." ABSOLUTE)
add_library(superfast_vault_store STATIC vault_store.c
  "${ROOT}/native/wallet-task-journal/task_journal.c"
  "${ROOT}/tests/native/vault-envelope/vault.c")
target_include_directories(superfast_vault_store PUBLIC
  "${CMAKE_CURRENT_SOURCE_DIR}" "${ROOT}/native/wallet-task-journal"
  "${ROOT}/tests/native/vault-envelope")
target_compile_options(superfast_vault_store PRIVATE -Wall -Wextra -Werror)
set_target_properties(superfast_vault_store PROPERTIES C_STANDARD 99 C_STANDARD_REQUIRED YES)
add_executable(vault_store_test "${ROOT}/tests/native/vault-store/store_test.c")
target_compile_options(vault_store_test PRIVATE -Wall -Wextra -Werror)
target_link_libraries(vault_store_test PRIVATE superfast_vault_store)
target_link_options(vault_store_test PRIVATE "-Wl,--wrap=fsync" "-Wl,-z,max-page-size=16384")
set_target_properties(vault_store_test PROPERTIES C_STANDARD 99 C_STANDARD_REQUIRED YES)
