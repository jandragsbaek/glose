#!/usr/bin/env bash
# The security scan (SAST) CI runs: `pnpm scan:sast`. Opengrep with the JavaScript and TypeScript
# security rules of opengrep/opengrep-rules at RULES_COMMIT, and Glose's own rules in .opengrep/.
#
# A finding that is safe gets `// nosemgrep: <rule-id>` and the reason on the line above it.
set -euo pipefail

RULES_COMMIT=f1d2b562b414783763fd02a6ed2736eaed622efa
RULE_FOLDERS=(
  javascript/lang/security
  javascript/browser/security
  typescript/lang/security
  typescript/react/security
)
# Rules that only add noise here, with the reason.
SKIPPED_RULES=(
  # Every RegExp built at runtime escapes its input; a slow pattern is detect-redos's job.
  detect-non-literal-regexp
  # Calls through a typed record (`actions[key]()`); TypeScript limits the keys.
  unsafe-dynamic-method
)

# Relative paths from the repo root: Opengrep names each rule after its file's path.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
rules="node_modules/.cache/opengrep-rules/$RULES_COMMIT"

if [[ ! -d "$rules" ]]; then
  download="$(mktemp -d)"
  curl -fsSL "https://codeload.github.com/opengrep/opengrep-rules/tar.gz/$RULES_COMMIT" |
    tar -xz -C "$download" --strip-components 1
  mkdir -p "$(dirname "$rules")"
  mv "$download" "$rules"
fi

configs=(--config .opengrep)
for folder in "${RULE_FOLDERS[@]}"; do
  files="$(find "$rules/$folder" -name '*.yaml' | sort)"
  if [[ -z "$files" ]]; then
    echo "No rules in $rules/$folder: the folder moved or the download failed." >&2
    exit 1
  fi
  while IFS= read -r file; do
    name="$(basename "$file" .yaml)"
    skip=false
    for skipped in "${SKIPPED_RULES[@]}"; do
      [[ "$name" == "$skipped" ]] && skip=true
    done
    [[ "$skip" == false ]] && configs+=(--config "$file")
  done <<< "$files"
done

exec opengrep scan --error --quiet --taint-intrafile \
  "${configs[@]}" \
  --exclude '*.test.ts' --exclude '*.test.tsx' --exclude 'testkit' \
  apps packages scripts "$@"
