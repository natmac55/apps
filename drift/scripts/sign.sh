#!/usr/bin/env bash
# Optional Firefox signing via web-ext (same idea as Sift).
# Requires AMO credentials in the environment — never commit secrets.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -z "${WEB_EXT_API_KEY:-}" || -z "${WEB_EXT_API_SECRET:-}" ]]; then
  echo "Set WEB_EXT_API_KEY and WEB_EXT_API_SECRET (Firefox Add-on API credentials)."
  echo "Then re-run: npm run sign"
  exit 1
fi

npx --yes web-ext sign \
  --source-dir . \
  --channel unlisted \
  --artifacts-dir web-ext-artifacts
