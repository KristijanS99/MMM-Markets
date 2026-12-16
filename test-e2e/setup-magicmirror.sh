#!/usr/bin/env bash
# Installs MagicMirror² for the browser test, server only, with this module
# and test-e2e/config.js. Meant for CI runners only.
#
#   test-e2e/setup-magicmirror.sh <tag> <directory>
set -euo pipefail

ref="${1:?usage: setup-magicmirror.sh <tag> <directory>}"
dir="${2:?usage: setup-magicmirror.sh <tag> <directory>}"
repo="$(cd "$(dirname "$0")/.." && pwd)"

git clone --quiet --depth 1 --branch "$ref" https://github.com/MagicMirrorOrg/MagicMirror.git "$dir"
# Server only: no development tools, no Electron (an optional dependency).
(cd "$dir" && npm ci --omit=dev --omit=optional --no-audit --no-fund --no-update-notifier)

# The module as a user gets it: the tracked files, then its own install.
mkdir -p "$dir/modules/MMM-Markets"
git -C "$repo" archive HEAD | tar -x -C "$dir/modules/MMM-Markets"
(cd "$dir/modules/MMM-Markets" && npm ci --omit=dev --no-audit --no-fund --no-update-notifier)

cp "$repo/test-e2e/config.js" "$dir/config/config.js"
# MagicMirror² logs an error in the browser when custom.css is missing.
touch "$dir/config/custom.css"
