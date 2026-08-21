#!/bin/bash

set -e

PROJECT_ROOT="$(cd "$(dirname "$0")" && pwd)"
BLOCKCHAIN_DIR="$PROJECT_ROOT/blockchain"
BACKEND_DIR="$PROJECT_ROOT/backend"

echo "======================================"
echo " Forensic Blockchain Project"
echo " Development Startup"
echo "======================================"

# --------------------------------------------------
# 1. Start Hardhat local blockchain
# --------------------------------------------------

echo ""
echo "[1/4] Starting Hardhat blockchain..."

cd "$BLOCKCHAIN_DIR"

if lsof -i :8545 >/dev/null 2>&1; then
    echo "Hardhat is already running on port 8545."
else
    npx hardhat node > "$PROJECT_ROOT/hardhat.log" 2>&1 &
    HARDHAT_PID=$!

    echo "Hardhat PID: $HARDHAT_PID"

    echo "Waiting for Hardhat..."

    for i in {1..30}; do
        if curl -s http://127.0.0.1:8545 >/dev/null 2>&1; then
            echo "Hardhat is ready."
            break
        fi

        sleep 1
    done
fi

# --------------------------------------------------
# 2. Deploy smart contract
# --------------------------------------------------

echo ""
echo "[2/4] Deploying EvidenceRegistration contract..."

cd "$BLOCKCHAIN_DIR"

npx hardhat ignition deploy \
    ignition/modules/EvidenceRegistration.ts \
    --network localhost

echo "Contract deployment completed."

# --------------------------------------------------
# 3. Verify contract configuration
# --------------------------------------------------

echo ""
echo "[3/4] Checking blockchain connection..."

cd "$BACKEND_DIR"

node src/test-blockchain.js

# --------------------------------------------------
# 4. Synchronize PostgreSQL evidence to blockchain
# --------------------------------------------------

echo ""
echo "[4/4] Synchronizing evidence with blockchain..."

cd "$PROJECT_ROOT"

node backend/src/scripts/syncBlockchain.js

# --------------------------------------------------
# 5. Start backend
# --------------------------------------------------

echo ""
echo "[5/5] Starting backend..."

cd "$BACKEND_DIR"

node src/index.js
