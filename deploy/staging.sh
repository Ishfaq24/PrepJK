#!/usr/bin/env bash
set -euo pipefail
image=$1
[[ "$image" =~ ^prepjk:[0-9a-f]{40}$ ]]
envfile=/etc/prepjk/staging.env
test -r "$envfile"
docker image inspect "$image" >/dev/null
opts=(--env-file "$envfile" -e PORT=3100 -e HOST=0.0.0.0 -e NODE_ENV=production --read-only --cap-drop ALL --security-opt no-new-privileges)
docker run --rm "${opts[@]}" "$image" node audit/preflight.mjs
# Keep the current instance running until the candidate passes database readiness.
candidate="prepjk-check-$$"
trap 'docker rm -f "$candidate" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$candidate" "${opts[@]}" "$image"
ready(){
  for n in {1..30}; do
    if docker exec "$1" node -e "fetch('http://127.0.0.1:3100/api/ready',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then return 0; fi
    sleep 2
  done
  return 1
}
ready "$candidate"
name=prepjk-staging
previous="$name-previous-$(date +%s)"
if docker container inspect "$name" >/dev/null 2>&1; then
  docker stop --time 35 "$name"
  docker rename "$name" "$previous"
  echo "Previous container retained as $previous"
fi
docker run -d --name "$name" --restart unless-stopped -p 127.0.0.1:3100:3100 "${opts[@]}" "$image"
ready "$name"
