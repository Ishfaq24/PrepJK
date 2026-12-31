#!/usr/bin/env bash
set -euo pipefail
image=$1
[[ "$image" =~ ^prepjk:[0-9a-f]{40}$ ]]
ready(){
  for n in {1..30}; do
    if docker exec "$1" node -e "fetch('http://127.0.0.1:3100/api/ready',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then return 0; fi
    sleep 2
  done
  return 1
}
name=prepjk-staging
run=$2
[[ "$run" =~ ^[0-9]+-[0-9]+$ ]]
previous="$name-previous-$run"
restore(){
  docker rename "$previous" "$name" && docker start "$name" && ready "$name"
}
if [[ "${3:-}" == rollback ]]; then
  # Refuse to remove an unrelated release if the host changed during smoke.
  [[ "$(docker inspect -f '{{index .Config.Labels "prepjk.run"}}' "$name")" == "$run" ]]
  docker container inspect "$previous" >/dev/null || { echo "No previous release available" >&2; exit 1; }
  docker rm -f "$name"
  restore
  exit 0
fi
envfile=${PREPJK_ENV_FILE:-/etc/prepjk/staging.env}
test -r "$envfile"
docker image inspect "$image" >/dev/null
opts=(-e GIT_SHA="${image#prepjk:}" --env-file "$envfile" -e PORT=3100 -e HOST=0.0.0.0 -e NODE_ENV=production --read-only --cap-drop ALL --security-opt no-new-privileges)
if [[ -n "${PREPJK_NETWORK:-}" ]]; then opts+=(--network "$PREPJK_NETWORK"); fi
docker run --rm "${opts[@]}" "$image" node audit/preflight.mjs
# Keep the current instance running until the candidate passes database readiness.
candidate="prepjk-check-$$"
trap 'docker rm -f "$candidate" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$candidate" "${opts[@]}" "$image"
ready "$candidate"
docker rm -f "$candidate"
trap - EXIT
has_previous=false
if docker container inspect "$name" >/dev/null 2>&1; then
  docker rename "$name" "$previous"
  has_previous=true
fi
recover(){
  trap - EXIT
  if [[ "$(docker inspect -f '{{index .Config.Labels "prepjk.run"}}' "$name" 2>/dev/null || true)" == "$run" ]]; then
    docker rm -f "$name"
  fi
  if $has_previous; then
    restore || echo "Rollback failed. Check $previous and database schema compatibility." >&2
  fi
  exit 1
}
trap recover EXIT
if $has_previous; then docker stop --time 35 "$previous"; fi
docker run -d --name "$name" --label "prepjk.run=$run" --restart unless-stopped -p 127.0.0.1:3100:3100 "${opts[@]}" "$image"
ready "$name"
trap - EXIT
