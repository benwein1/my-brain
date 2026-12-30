#!/bin/sh
# Run before each push that changes the app: gives it a new build id so open apps pick it up.
# Usage: scripts/bump.sh            (build id = UTC date and time)
set -e
cd "$(dirname "$0")/.."
B=$(date -u +%Y-%m-%d.%H%M)
sed -i.bak "s/^const BUILD = \".*\";/const BUILD = \"$B\";/" sw.js js/app.js && rm -f sw.js.bak js/app.js.bak
printf '{"build": "%s"}\n' "$B" > version.json
echo "build $B"
