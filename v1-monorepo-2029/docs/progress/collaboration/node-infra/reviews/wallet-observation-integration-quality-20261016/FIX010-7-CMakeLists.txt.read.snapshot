cmake_minimum_required(VERSION 3.22)
project(superfast_wallet_observation_android LANGUAGES C)

# Compile the existing normal observer and its exact dependencies, never a copied
# implementation, public consumer, test seam, or the separate custody-host JNI.
set(NH_BUILD_PUBLIC_TESTS OFF CACHE BOOL "No host public consumers" FORCE)
set(NR_BUILD_MINIMUM_TEST OFF CACHE BOOL "No historical seed consumer" FORCE)
set(NR_STATIC_PUBLIC_TEST OFF CACHE BOOL "No public executable execution" FORCE)
add_subdirectory("${CMAKE_CURRENT_SOURCE_DIR}/../../wallet-custody/observation"
  observation EXCLUDE_FROM_ALL)
