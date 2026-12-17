cmake_minimum_required(VERSION 3.22)
project(superfast_native_signature_provider_candidate VERSION 0.1.0 LANGUAGES C)

if(NOT CMAKE_SYSTEM_NAME STREQUAL "Android")
  message(FATAL_ERROR "NSP_ANDROID_TARGET_REQUIRED")
endif()
if(NOT ANDROID_NATIVE_API_LEVEL STREQUAL "24")
  message(FATAL_ERROR "NSP_ANDROID_API_24_REQUIRED")
endif()
if(NOT ANDROID_ABI STREQUAL "x86_64" AND
   NOT ANDROID_ABI STREQUAL "arm64-v8a")
  message(FATAL_ERROR "NSP_ANDROID_ABI_UNSUPPORTED")
endif()

set(SECP256K1_SOURCE_DIR "" CACHE PATH "Explicit acquired libsecp256k1 v0.8.0 source")
set(NSP_VECTORS_INCLUDE_DIR "" CACHE PATH "Explicit directory containing root-generated nsp_vectors.h")
if(NOT IS_ABSOLUTE "${SECP256K1_SOURCE_DIR}" OR
   NOT EXISTS "${SECP256K1_SOURCE_DIR}/include/secp256k1_recovery.h" OR
   NOT EXISTS "${SECP256K1_SOURCE_DIR}/include/secp256k1_preallocated.h" OR
   NOT EXISTS "${SECP256K1_SOURCE_DIR}/CMakeLists.txt")
  message(FATAL_ERROR "NSP_PROVIDER_SOURCE_REQUIRED")
endif()
if(NOT IS_ABSOLUTE "${NSP_VECTORS_INCLUDE_DIR}" OR
   NOT EXISTS "${NSP_VECTORS_INCLUDE_DIR}/nsp_vectors.h")
  message(FATAL_ERROR "NSP_PUBLIC_VECTORS_REQUIRED")
endif()

# No FetchContent, download, provider tests, benchmark or unused modules.
set(BUILD_SHARED_LIBS OFF CACHE BOOL "Static candidate only" FORCE)
set(SECP256K1_INSTALL OFF CACHE BOOL "No install target" FORCE)
set(SECP256K1_ENABLE_MODULE_RECOVERY ON CACHE BOOL "Recoverable ECDSA" FORCE)
foreach(module ECDH EXTRAKEYS SCHNORRSIG MUSIG ELLSWIFT SILENTPAYMENTS)
  set(SECP256K1_ENABLE_MODULE_${module} OFF CACHE BOOL "Disabled candidate module" FORCE)
endforeach()
foreach(kind BENCHMARK TESTS EXHAUSTIVE_TESTS CTIME_TESTS EXAMPLES)
  set(SECP256K1_BUILD_${kind} OFF CACHE BOOL "Disabled provider executable" FORCE)
endforeach()
set(SECP256K1_USE_EXTERNAL_DEFAULT_CALLBACKS OFF CACHE BOOL "No external default callbacks" FORCE)
set(SECP256K1_EXPERIMENTAL OFF CACHE BOOL "No experimental provider settings" FORCE)
set(SECP256K1_VALGRIND OFF CACHE STRING "No Valgrind target" FORCE)
add_subdirectory("${SECP256K1_SOURCE_DIR}" "${CMAKE_CURRENT_BINARY_DIR}/provider-build" EXCLUDE_FROM_ALL)

add_library(superfast_nsp STATIC provider.c)
target_include_directories(superfast_nsp PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}")
target_link_libraries(superfast_nsp PRIVATE secp256k1)
set_target_properties(superfast_nsp PROPERTIES C_STANDARD 99 C_STANDARD_REQUIRED YES C_EXTENSIONS NO)

add_executable(nsp_provider_test provider_test.c)
target_include_directories(nsp_provider_test PRIVATE "${NSP_VECTORS_INCLUDE_DIR}")
target_link_libraries(nsp_provider_test PRIVATE superfast_nsp)
target_link_options(nsp_provider_test PRIVATE "-Wl,-z,max-page-size=16384")
set_target_properties(nsp_provider_test PROPERTIES C_STANDARD 99 C_STANDARD_REQUIRED YES C_EXTENSIONS NO)
if(CMAKE_C_COMPILER_ID MATCHES "Clang|GNU")
  target_compile_options(superfast_nsp PRIVATE -Wall -Wextra -Werror)
  target_compile_options(nsp_provider_test PRIVATE -Wall -Wextra -Werror)
endif()
