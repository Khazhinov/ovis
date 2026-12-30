#!/usr/bin/env bash
# Builds libghostty-vt for the Android app into ovis-terminal/engine/<abi>: Ghostty publishes none for Android. Its source and Zig are
# taken by their checksums (PACKAGING-LIBGHOSTTY.md there), and the version is the one of apps/mobile/ios/OvisTerminal.
#
#   ANDROID_HOME=~/Android/Sdk apps/mobile/android/ovis-terminal/engine.sh [arm64-v8a] [x86_64]
#
# With its own options: without SIMD it is linked to no libc, and brings a calloc and a free that take the place of Android's.
set -euo pipefail
version=1.1.0 zig=0.17.0 here="$(cd "$(dirname "$0")" && pwd)" work="$(mktemp -d "${TMPDIR:-/tmp}/ovis-engine.XXXXXX")"
trap 'rm -rf "$work"' EXIT
get() { curl -fsSL -o "$work/$1" "$2" && echo "$3  $work/$1" | sha256sum -c --quiet; }
get source.tar.gz "https://release.files.ghostty.org/libghostty-vt/$version/libghostty-vt-$version.tar.gz" e6bc7f1299b57c74c61fbf8d8a05cc102974d0a848731dae568bb7a362eee570
get deps.tar.gz "https://release.files.ghostty.org/libghostty-vt/$version/libghostty-vt-$version-deps.tar.gz" a4165a3ad16193a0740eb77d1b1379d43cfd90f42d42a89bf74ce21794eb5ac8
get zig.tar.xz "https://ziglang.org/download/$zig/zig-x86_64-linux-$zig.tar.xz" 1cbe9df9f27e6b78d14ccbca43b6703a404ef79ef1c463de901d7f088d4e2026
for file in source.tar.gz deps.tar.gz zig.tar.xz; do tar -xf "$work/$file" -C "$work" --no-same-owner; done
export ANDROID_NDK_HOME="${ANDROID_NDK_HOME:-$(ls -d "$ANDROID_HOME"/ndk/* | sort -V | tail -n 1)}"
for abi in "${@:-arm64-v8a x86_64}"; do for one in $abi; do
  case $one in arm64-v8a) target=aarch64-linux-android ;; x86_64) target=x86_64-linux-android ;; *) echo "no such abi: $one" >&2; exit 1 ;; esac
  (cd "$work/libghostty-vt-$version" && ZIG_GLOBAL_CACHE_DIR="$work/global-$one" ZIG_LOCAL_CACHE_DIR="$work/local-$one" "$work/zig-x86_64-linux-$zig/zig" build -j"${JOBS:-8}" --system "$work/libghostty-vt-$version-deps" -Dtarget="$target" -Doptimize=ReleaseFast -Dstrip=true --prefix "$work/out-$one")
  rm -rf "$here/engine/$one"; mkdir -p "$here/engine/$one"
  cp "$work/out-$one/lib/libghostty-vt.a" "$here/engine/$one/"; cp -R "$work/out-$one/include" "$here/engine/"
done; done
