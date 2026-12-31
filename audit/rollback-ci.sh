#!/usr/bin/env bash
set -euo pipefail
# Only run on the disposable GitHub-hosted image job, after the restart smoke.
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
[[ "$PREPJK_NETWORK" == github_network_* ]]
[[ "$(docker inspect -f '{{.Config.Image}}' candidate)" == "prepjk:$GITHUB_SHA" ]]
if docker container inspect prepjk-staging >/dev/null 2>&1; then exit 1; fi
export PREPJK_ENV_FILE="$RUNNER_TEMP/rollback.env"
umask 077
cat > "$PREPJK_ENV_FILE" <<'ENV'
PUBLIC_ORIGIN=https://ci.example.org
INVITE_ONLY=false
DATABASE_URL=postgresql://prepjk_ci:disposable_ci_only@postgres:5432/prepjk_rollback
ENV
docker run --rm --network "$PREPJK_NETWORK" -e PGPASSWORD=disposable_ci_only postgres:16 createdb -h postgres -U prepjk_ci prepjk_rollback
image="prepjk:$GITHUB_SHA"
first="$GITHUB_RUN_ID-1"
second="$GITHUB_RUN_ID-2"
cleanup(){
  docker logs prepjk-staging || true
  docker rm -f prepjk-staging "prepjk-staging-previous-$second" || true
}
trap cleanup EXIT
bash deploy/staging.sh "$image" "$first"
original=$(docker inspect -f '{{.Id}}' prepjk-staging)
# No fallback exists on a first deploy. Refuse rollback without losing the service.
if bash deploy/staging.sh "$image" "$first" rollback; then exit 1; fi
[[ "$(docker inspect -f '{{.Id}}' prepjk-staging)" == "$original" ]]
bash deploy/staging.sh "$image" "$second"
[[ "$(docker inspect -f '{{.Id}}' prepjk-staging)" != "$original" ]]
node audit/smoke.mjs --ci-container
bash deploy/staging.sh "$image" "$second" rollback
[[ "$(docker inspect -f '{{.Id}}' prepjk-staging)" == "$original" ]]
node audit/smoke.mjs --ci-container --after-restart
