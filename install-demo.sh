#!/usr/bin/env bash
set -euo pipefail
umask 077

checkout=$(cd "$(dirname "$0")" && pwd)

mode=install
start=1

case "${1:-}" in
    --verify-only)
        mode=verify
        shift
        ;;
    --no-start)
        start=0
        shift
        ;;
esac

if [[ "$mode" == verify ]]; then
    [[ $# -le 1 ]] || exit 1
    dest="${1:-$HOME/forensic-rc13-verification}"
else
    [[ $# -le 2 ]] || exit 1
    src=$(realpath "${1:-$HOME/forensic-blockchain-project}")
    dest="${2:-$HOME/forensic-demo-v2}"
fi

dest=$(realpath -m "$dest")

if [[ -e "$dest" || -L "$dest" ]]; then
    echo "Destination already exists: $dest"
    exit 1
fi

if [[ -n "$(git -C "$checkout" status --porcelain)" ]]; then
    echo "Commit reviewed release changes before installation."
    exit 1
fi

for cmd in git tar curl npm node python3 ffmpeg ffprobe pdftoppm pdfinfo flock; do
    command -v "$cmd" >/dev/null || {
        echo "Missing prerequisite: $cmd"
        exit 1
    }
done

if [[ "$mode" == install ]]; then
    for cmd in pg_dump createdb pg_restore; do
        command -v "$cmd" >/dev/null || {
            echo "Missing prerequisite: $cmd"
            exit 1
        }
    done

    test -f "$src/backend/.env"
    test -d "$src/backend/uploads/evidence"

    if find "$src/backend/uploads" -type l -print -quit | grep -q .; then
        echo "Review upload symlinks first."
        exit 1
    fi
fi

unset NODE_ENV NODE_OPTIONS PYTHONPATH PYTHONHOME
unset DB_NAME DB_PASSWORD DB_USER DB_HOST DB_PORT
unset JWT_SECRET PRIVATE_KEY CONTRACT_ADDRESS BLOCKCHAIN_RPC_URL

export OPENBLAS_NUM_THREADS=1
export OMP_NUM_THREADS=1

mkdir -m 700 "$dest"

echo "Private installation directory: $dest"

trap 'echo "Installation failed. Retaining private directory: $dest" >&2' ERR

git -C "$checkout" archive HEAD | tar -x -C "$dest"

cd "$dest"

echo "===== INDEPENDENT PYTHON ENVIRONMENT ====="

python3 -I -m venv forensic-ai

./forensic-ai/bin/python3 -m pip install \
    --no-cache-dir pip==26.2.1

./forensic-ai/bin/python3 -m pip install \
    --no-cache-dir \
    --only-binary=:all: \
    -r ai-engine/requirements.txt

./forensic-ai/bin/python3 -m pip check

./forensic-ai/bin/python3 -I -c \
    'import PIL; assert PIL.__version__ == "13.0.0"'

echo "===== NODE DEPENDENCIES ====="

for dir in backend frontend blockchain runtime; do
    (
        cd "$dir"
        npm ci --no-audit --no-fund
    )
done

mkdir -p runtime/state

node -e 'for (const x of ["ganache","solc","pdfkit"]) require("./runtime/node_modules/"+x)'

echo "===== SYNTAX CHECKS ====="

./forensic-ai/bin/python3 -m compileall -q ai-engine runtime

find backend/src backend/scripts runtime \
    -path '*/node_modules' -prune -o \
    \( -name '*.js' -o -name '*.cjs' \) \
    -print0 | xargs -0 -r -n1 node --check

echo "===== SYNTHETIC VERIFICATION ====="

./forensic-ai/bin/python3 runtime/evaluate_rc11.py </dev/null

(
    cd blockchain
    ./node_modules/.bin/hardhat test </dev/null
)

if [[ "$mode" == verify ]]; then
    test ! -e backend/.env
    test ! -e runtime/state/database

    echo "Source-only verification completed."
    echo "No evidence copied or database created."
    echo "Verified directory: $dest"
    exit 0
fi

echo "===== CREATE PRIVATE DEMONSTRATION ====="

mkdir -p backend/uploads

cp -a --reflink=auto "$src/backend/uploads/." backend/uploads/

chmod -R go-rwx backend/uploads

./forensic-ai/bin/python3 runtime/clone.py "$src"

node runtime/key.cjs

echo "Installed in $dest"

if [[ "$start" == 1 ]]; then
    exec ./run-demo.sh
fi

echo "Installation completed without starting services."
echo "Start manually using: bash \"$dest/run-demo.sh\""
