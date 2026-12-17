cmake_minimum_required(VERSION 3.22)
project(superfast_android_task_journal_host VERSION 0.1.0 LANGUAGES C)

if(NOT CMAKE_SYSTEM_NAME STREQUAL "Android")
  message(FATAL_ERROR "TJ_ANDROID_TARGET_REQUIRED")
endif()
if(NOT ANDROID_NATIVE_API_LEVEL STREQUAL "24")
  message(FATAL_ERROR "TJ_ANDROID_API_24_REQUIRED")
endif()
if(NOT ANDROID_ABI STREQUAL "x86_64" AND NOT ANDROID_ABI STREQUAL "arm64-v8a")
  message(FATAL_ERROR "TJ_ANDROID_ABI_UNSUPPORTED")
endif()

add_library(superfast_task_journal_jni SHARED
  "${CMAKE_CURRENT_SOURCE_DIR}/../task_journal.c"
  "${CMAKE_CURRENT_SOURCE_DIR}/jni/task_journal_jni.c")
target_include_directories(superfast_task_journal_jni PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/..")
set_target_properties(superfast_task_journal_jni PROPERTIES
  C_STANDARD 99 C_STANDARD_REQUIRED YES C_EXTENSIONS NO POSITION_INDEPENDENT_CODE YES)
target_compile_options(superfast_task_journal_jni PRIVATE -Wall -Wextra -Werror)
target_link_options(superfast_task_journal_jni PRIVATE
  "-Wl,-z,max-page-size=16384" "-Wl,-z,common-page-size=16384")
