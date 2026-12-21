#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
unset DB_NAME DB_HOST DB_PORT DB_USER DB_PASSWORD CONTRACT_ADDRESS PRIVATE_KEY BLOCKCHAIN_RPC_URL INIT_REPLICA
review=0
./forensic-ai/bin/python3 runtime/inventory.py || { rc=$?; [[ $rc == 2 ]] || exit "$rc"; review=2; }
node backend/src/scripts/syncBlockchain.js
(cd backend && node scripts/masterForensicAudit.js) || { rc=$?; [[ $rc == 2 ]] || exit "$rc"; review=2; }
exit "$review"
