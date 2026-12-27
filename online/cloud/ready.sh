#!/bin/bash
# Prepares the computer in the cloud for a shift. Does nothing that is already done.
set -e
cd "$(dirname "$0")/../.."
[ -d node_modules/esbuild ] || npm ci --no-audit --no-fund --silent
lock=$(git rev-parse HEAD:film/package-lock.json)
if [ "$(cat film/node_modules/.ready 2>/dev/null)" != "$lock" ]; then npm ci --prefix film --no-audit --no-fund --silent; echo "$lock" > film/node_modules/.ready; fi
now=$(git rev-parse HEAD:online HEAD:package-lock.json | tr '\n' ' ')
if [ ! -f online/dist/app.js ] || [ "$(cat .work/built 2>/dev/null)" != "$now" ]; then npm run --silent online:build; mkdir -p .work; echo "$now" > .work/built; fi
command -v ffmpeg >/dev/null || { echo "ffmpeg is missing"; exit 1; }
echo ready
