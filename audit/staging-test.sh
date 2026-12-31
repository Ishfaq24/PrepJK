#!/usr/bin/env bash
# Exercise staging cutover with a simulated Docker CLI and no network or secrets.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export log="$work/calls"
sed 's|^envfile=.*|envfile=/dev/null|' deploy/staging.sh > "$work/deploy"
sleep(){ :; }
docker(){
  echo "$*" >> "$log"
  case "$1" in
    container) if [[ "$fault" == missing ]]; then return 1; fi ;;
    inspect) echo "$label" ;;
    exec)
      if [[ "$2" == prepjk-check-* ]]; then [[ "$fault" != candidate ]]; return; fi
      if [[ "$fault" == replacement ]] && ! grep -qx 'start prepjk-staging' "$log"; then return 1; fi
      ;;
    run) if [[ "$fault" == bind && "$*" == *"--label "* ]]; then return 1; fi ;;
  esac
}
export -f docker sleep
export label=123-1 fault=none
args=("$work/deploy" "prepjk:$(printf '%040d' 1)" 123-1)
for fault in candidate bind replacement; do
  : > "$log"
  if bash "${args[@]}"; then echo "Expected failure for $fault"; exit 1; fi
  if [[ "$fault" == candidate ]]; then
    if grep -q '^rename ' "$log"; then exit 1; fi
  else
    grep -qx 'start prepjk-staging' "$log"
    tail -1 "$log" | grep -q '^exec prepjk-staging '
  fi
done
fault=none
: > "$log"
bash "${args[@]}"
if grep -qx 'start prepjk-staging' "$log"; then exit 1; fi
: > "$log"
if fault=missing bash "${args[@]}" rollback; then exit 1; fi
if label=other bash "${args[@]}" rollback; then exit 1; fi
if grep -q '^rm ' "$log"; then exit 1; fi
bash "${args[@]}" rollback
grep -qx 'start prepjk-staging' "$log"
