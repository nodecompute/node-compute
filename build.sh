#!/bin/sh
set -eu
case "$(uname -s)" in
  Darwin) compiler=clang++; set -- ;;
  Linux) compiler=g++; set -- -l:libcrypto.so.3 ;;
  *) echo "Build on macOS or Linux with OpenSSL 3" >&2; exit 1 ;;
esac
"${CXX:-$compiler}" -std=c++17 -O3 -DNDEBUG -pthread \
  -Ivendor/PAM/include -Ivendor/CPAM/include -Ivendor/parlaylib/include \
  engine.cpp "$@" -o engine.new
mv engine.new engine
