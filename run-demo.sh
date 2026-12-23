#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
exec 9>runtime/state/run.lock
flock -n 9 || { echo 'Demo already running'; exit 1; }
unset JWT_EXPIRES_IN DB_NAME DB_USER DB_PASSWORD DB_HOST DB_PORT PORT CONTRACT_ADDRESS PRIVATE_KEY BLOCKCHAIN_RPC_URL JWT_SECRET INIT_REPLICA
export NODE_ENV=development
python3 - <<'PY'
import socket
for port in (18545,15000,15173):
    with socket.socket() as s:
        s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
        s.bind(("127.0.0.1",port))
PY
./forensic-ai/bin/python3 - <<'PY'
from dotenv import dotenv_values
from pathlib import Path
v=dotenv_values("backend/.env")
if v["DB_NAME"]!=Path("runtime/state/database").read_text() or not v["DB_NAME"].startswith("forensic_demo_"):
    raise SystemExit("Wrong database")
PY
node backend/scripts/workspaceMigration.js
export UWS_USE_FALLBACK=true
pids=()
cleanup(){
  trap - EXIT INT TERM
  for p in "${pids[@]}"; do kill -TERM "$p" 2>/dev/null || true; done
  wait || true
}
trap cleanup EXIT
trap 'exit 0' INT TERM
wait_ready(){
  for i in {1..120}; do
    kill -0 "$1" || return 1
    if [[ "$2" == ledger ]]; then
      if [[ -f runtime/state/ready && $(cat runtime/state/ready) == "$1" ]]; then return; fi
    elif curl -fsS --max-time 2 "http://127.0.0.1:$2/" >/dev/null 2>&1; then return; fi
    sleep 1
  done
  echo "Startup timed out"; return 1
}
rm -f runtime/state/ready
node runtime/ledger.cjs &
ledger=$!
pids+=("$ledger")
wait_ready "$ledger" ledger
if [[ ! -e runtime/state/imported ]]; then
  echo 'Creating a local replica from the database copy. Historical receipts remain unchanged.'
  INIT_REPLICA=yes node backend/src/scripts/syncBlockchain.js
  INIT_REPLICA=yes node runtime/provenance.cjs
  node runtime/checkpoint.cjs
  echo "Testing a clean ledger restart before opening the application"
  kill -TERM "$ledger"
  wait "$ledger"
  pids=()
  rm -f runtime/state/ready
  node runtime/ledger.cjs &
  ledger=$!
  pids+=("$ledger")
  wait_ready "$ledger" ledger
  node runtime/checkpoint.cjs
  touch runtime/state/imported
fi
node backend/src/scripts/syncBlockchain.js
node runtime/provenance.cjs
node runtime/checkpoint.cjs
(cd backend && exec node src/index.js) &
api=$!
pids=("$api" "${pids[@]}")
wait_ready "$api" 15000
(cd frontend && VITE_API_URL=http://127.0.0.1:15000/api exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 15173 --strictPort) &
web=$!
pids=("$web" "${pids[@]}")
wait_ready "$web" 15173
echo "Demo http://127.0.0.1:15173 — keep this terminal open. Ctrl+C to stop."
wait -n
exit 1
