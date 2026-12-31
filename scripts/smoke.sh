#!/usr/bin/env bash
# Compare each production response with the artifact from this run. A successful
# HTTP response can still belong to the previous Worker during propagation.
set -euo pipefail
base=${1:?Pass the production origin}
response=$(mktemp)
trap 'rm -f "$response"' EXIT

verify_resource() {
  local resource=$1 path=$1
  if [[ "$resource" == index.html ]]; then path=""; fi
  curl --fail --silent --show-error --connect-timeout 8 --max-time 20 \
    "$base/$path" -o "$response" || return 1
  case "$resource" in
    api/*) jq -e '.["10"]["2025"] == [2526272,2896296]' "$response" >/dev/null ;;
    *) cmp -s "$response" "dist/$resource" ;;
  esac
}

resources=(
  index.html 'api/v1/population?province=10' data/grids/native/N12E099-0-0-0.bin
  data/grids/projection/index.json data/refresh.json data/editions.json
  data/villages/83.json data/overlays/500.csv data/villages.xlsx
)
for resource in "${resources[@]}"; do
  for attempt in {1..12}; do
    if verify_resource "$resource"; then
      echo "Verified $resource"
      break
    fi
    if ((attempt == 12)); then
      echo "Production mismatch or request failure for $resource after $attempt attempts" >&2
      exit 1
    fi
    echo "Waiting for $resource to match this deployment ($attempt/12)"
    sleep 5
  done
done
