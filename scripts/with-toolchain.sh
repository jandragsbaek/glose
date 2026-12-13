#!/usr/bin/env bash
set -euo pipefail

if [[ $# -eq 0 ]]; then
  printf 'Usage: %s <command> [arguments...]\n' "$0" >&2
  exit 2
fi

if [[ $(uname -s) != Linux || $(uname -m) != x86_64 ]]; then
  echo 'This bootstrap is for x86-64 Linux. On other platforms, use mise exec -- <command>.' >&2
  exit 1
fi

root=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
if [[ "$(pwd -P)/" != "$root/"* ]]; then
  echo 'Run this wrapper from inside the Glose checkout.' >&2
  exit 1
fi
toolchain="$root/.glose-toolchain"
version=v2026.12.7
mise="$toolchain/mise-$version"

if [[ ! -x "$mise" ]]; then
  (
    mkdir -p -- "$toolchain"
    staging=$(mktemp -d -- "$toolchain/bootstrap.XXXXXXXX")
    trap 'rm -rf -- "$staging"' EXIT
    archive="mise-$version-linux-x64.tar.gz"
    curl --disable --fail --silent --show-error --location --proto '=https' --retry 2 \
      --output "$staging/$archive" "https://github.com/jdx/mise/releases/download/$version/$archive"
    printf '%s  %s\n' a2d323c21b4e5386fe556aef130f2268620ad0a2fc4c7aff664e4275868a749f \
      "$staging/$archive" | sha256sum --check --quiet
    tar -xOzf "$staging/$archive" mise/bin/mise > "$staging/mise"
    chmod 755 "$staging/mise"
    mv -fT -- "$staging/mise" "$mise"
  )
fi

export MISE_CONFIG_DIR="$toolchain/config" MISE_DATA_DIR="$toolchain/data"
export MISE_CACHE_DIR="$toolchain/cache" MISE_STATE_DIR="$toolchain/state"
export MISE_CEILING_PATHS="$(dirname -- "$root")" MISE_TRUSTED_CONFIG_PATHS="$root/mise.toml"
# Child commands must find the pinned tools even when PATH already contains other versions.
export MISE_ACTIVATE_AGGRESSIVE=1
exec "$mise" exec -- "$@"
