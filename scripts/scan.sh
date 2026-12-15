#!/usr/bin/env bash
# Every `scan:*` script in package.json, one after another: `pnpm scan`. A failed scan does not
# stop the next one, and the summary at the end names each scan that failed.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit

failed=()
while IFS= read -r scan; do
  echo "::group::$scan"
  pnpm --silent run "$scan" || failed+=("$scan")
  echo "::endgroup::"
done < <(node -p 'Object.keys(require("./package.json").scripts).filter((name) => name.startsWith("scan:")).join("\n")')

if ((${#failed[@]} > 0)); then
  printf 'Failed: %s\n' "${failed[@]}"
  exit 1
fi
echo "Every scan passed."
