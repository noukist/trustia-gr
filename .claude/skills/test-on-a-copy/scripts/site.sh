#!/usr/bin/env bash
# =============================================================
# The site on the throwaway copy, kept running while you work
# =============================================================
#   site.sh up              the copy and the site on http://localhost:3100
#   site.sh build           after a change in the code: build and start again
#   site.sh test 05 -g Χ2   some stories of tests/copy/, on what is running
#   site.sh sql "select 1"  a question to the copy's database, or a file on stdin
#   site.sh down            stop the site and remove the copy
#
# `npm run check:all` is still the final word: it starts from zero.
# =============================================================
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
PORT=3100
PID=/tmp/trustia-copy-site.pid
LOG=/tmp/trustia-copy-site.log

docker_up() {
  docker info >/dev/null 2>&1 && return
  if ! command -v dockerd >/dev/null; then echo "Docker is not running. Open Docker Desktop first."; exit 1; fi
  nohup dockerd >/tmp/dockerd.log 2>&1 &
  for _ in $(seq 30); do docker info >/dev/null 2>&1 && return; sleep 1; done
  echo "Docker did not start:"; tail -5 /tmp/dockerd.log; exit 1
}

# Only the addresses of the copy. The empty keys win over an .env.local,
# so nothing here can reach a paid service or the live project.
copy_env() {
  [ -f .env.copy ] || { echo "There is no copy yet: site.sh up"; exit 1; }
  set -a; . ./.env.copy; set +a
  case "$NEXT_PUBLIC_SUPABASE_URL" in http://127.0.0.1:*|http://localhost:*) ;; *) echo "Not a copy: $NEXT_PUBLIC_SUPABASE_URL"; exit 1;; esac
  export RESEND_API_KEY= STRIPE_SECRET_KEY= STRIPE_WEBHOOK_SECRET= SUPABASE_SERVICE_ROLE_KEY= \
    GOOGLE_MAPS_API_KEY= GOOGLE_TRANSLATE_API_KEY= NEXT_PUBLIC_GOOGLE_MAPS_API_KEY= NEXT_PUBLIC_GOOGLE_PLACES_KEY= NEXT_PUBLIC_GA_ID=
  if [ -z "${CHROMIUM_PATH:-}" ] && [ -x /opt/pw-browsers/chromium ]; then export CHROMIUM_PATH=/opt/pw-browsers/chromium; fi
}

stop_site() {
  [ -f "$PID" ] && kill "$(cat "$PID")" 2>/dev/null || true
  rm -f "$PID"
}

build() {
  copy_env; stop_site
  node node_modules/next/dist/bin/next build >"$LOG" 2>&1 || { tail -30 "$LOG"; exit 1; }
  nohup node node_modules/next/dist/bin/next start -p $PORT >>"$LOG" 2>&1 &
  echo $! >"$PID"
  for _ in $(seq 30); do
    kill -0 "$(cat "$PID")" 2>/dev/null || { tail -5 "$LOG"; rm -f "$PID"; exit 1; }
    curl -fs -o /dev/null http://localhost:$PORT/login && { echo "The site answers on http://localhost:$PORT"; return; }
    sleep 1
  done
  tail -5 "$LOG"; exit 1
}

case "${1:-}" in
  up)    docker_up; [ -d node_modules ] || npm ci --no-audit --no-fund; node tests/local/copy.mjs start; build ;;
  build) build ;;
  test)  shift; copy_env; node node_modules/@playwright/test/cli.js test -c playwright.copy.config.ts --reporter=list "$@" ;;
  sql)   shift; if [ $# -gt 0 ]; then printf '%s\n' "$1"; else cat; fi | docker exec -i supabase_db_trustia-copy psql -U postgres -d postgres -v ON_ERROR_STOP=1 ;;
  down)  stop_site; node tests/local/copy.mjs stop ;;
  *)     sed -n '2,12p' "$0"; exit 1 ;;
esac
