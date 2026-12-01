#!/usr/bin/env bash
# LiteSVM integration tests (WSL). Extra args go to vitest, e.g. -t "settle".
set -eo pipefail
cd "$(dirname "$0")/../tests"
node node_modules/vitest/vitest.mjs run "$@" 2>&1 | grep -vE "CJS build of Vite|bigint: Failed" || true
