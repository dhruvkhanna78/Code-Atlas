#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://localhost:3001}"
REPO_URL="${2:-https://github.com/jonschlinkert/is-odd}"

echo "1) Checking health endpoint..."
curl -sf "${BASE_URL}/api/health" | grep -q '"status":"ok"'
echo "   OK"

echo "2) Ingesting ${REPO_URL}..."
INGEST_JSON=$(curl -sf -X POST "${BASE_URL}/api/repos" \
  -H "Content-Type: application/json" \
  -d "{\"url\":\"${REPO_URL}\"}")
REPO_ID=$(node -e "const d = JSON.parse(process.argv[1]); console.log(d.repo.id);" "${INGEST_JSON}")
echo "   Ingested repo id=${REPO_ID}"

echo "3) Fetching dependency graph..."
curl -sf "${BASE_URL}/api/repos/${REPO_ID}/graph" | grep -q '"fileCount"'
echo "   OK"

echo "4) Running impact analysis..."
curl -sf -X POST "${BASE_URL}/api/repos/${REPO_ID}/impact" \
  -H "Content-Type: application/json" \
  -d '{"type":"file","target":"index.js","includeSummary":false}' | grep -q '"totalAffected"'
echo "   OK"

echo "5) Cleaning up repository..."
curl -sf -o /dev/null -X DELETE "${BASE_URL}/api/repos/${REPO_ID}"
echo "   Smoke test passed!"
