#!/usr/bin/env bash
# Bundle edge/<fn>/index.ts with the shared src/lib code and deploy it to the
# Supabase project "fillsign" through the Management API.
# Usage: scripts/deploy-edge.sh [xmas-api]   (needs api.supabase.com credentials)
set -euo pipefail
cd "$(dirname "$0")/.."
FN=${1:-xmas-api}
REF=${SUPABASE_PROJECT_REF:-qxicmbqqyedtggaowvrr}
OUT=edge/dist/$FN
mkdir -p "$OUT"
bunx tsc --noEmit -p edge/tsconfig.json
bun build "edge/$FN/index.ts" --target=browser --format=esm --external 'npm:*' --external 'jsr:*' --outfile "$OUT/index.js"
curl -fsS -X POST "https://api.supabase.com/v1/projects/$REF/functions/deploy?slug=$FN" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:-proxy-injected}" \
  -F "metadata={\"entrypoint_path\":\"index.js\",\"name\":\"$FN\",\"verify_jwt\":false};type=application/json" \
  -F "file=@$OUT/index.js;filename=index.js;type=application/javascript"
echo
