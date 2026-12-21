#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ -f runtime/state/database ]]; then
  exec ./run-demo.sh
fi
echo "Persistent demo not initialized. Run install-demo.sh from a separate release checkout."
echo "No Hardhat deployment, historical replay or database modification attempted."
exit 1
