cmake_minimum_required(VERSION 3.18)
project(web_x0x_link LANGUAGES CXX)

set(ABLETON_LINK_SDK "" CACHE PATH "Checkout of Ableton Link SDK with its submodules")
if(NOT ABLETON_LINK_SDK)
  include(FetchContent)
  FetchContent_Declare(ableton_link
    GIT_REPOSITORY https://github.com/Ableton/link.git
    GIT_TAG Link-4.1.1
    GIT_SHALLOW TRUE
    SOURCE_SUBDIR cmake_include)
  FetchContent_MakeAvailable(ableton_link)
  set(ABLETON_LINK_SDK "${ableton_link_SOURCE_DIR}")
endif()

include("${ABLETON_LINK_SDK}/AbletonLinkConfig.cmake")
add_executable(web-x0x-link link.cpp)
target_compile_features(web-x0x-link PRIVATE cxx_std_17)
target_link_libraries(web-x0x-link PRIVATE Ableton::Link)
