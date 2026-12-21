#!/usr/bin/env bash
set -euo pipefail
umask 077
checkout=$(cd "$(dirname "$0")" && pwd)
src="${1:-$HOME/forensic-blockchain-project}"
src=$(realpath "$src")
dest="$HOME/forensic-demo-v2"
if [[ -e "$dest" ]]; then echo "Already exists: $dest. Run ./run-demo.sh there if setup completed."; exit 1; fi
for cmd in git tar curl npm node pg_dump createdb pg_restore flock; do command -v "$cmd" >/dev/null || { echo "Missing $cmd"; exit 1; }; done
cd "$src"
test -f backend/.env && test -d backend/uploads/evidence
if find backend/uploads -type l -print -quit | grep -q .; then echo 'Review upload symlinks first'; exit 1; fi
./forensic-ai/bin/python3 -c 'import psycopg2,dotenv'
tmp=$(mktemp -d "$HOME/.forensic-build.XXXXXXXX")
echo "Private build directory $tmp"
git -C "$checkout" archive HEAD | tar -x -C "$tmp"
cd "$tmp"
unset NODE_ENV NODE_OPTIONS DB_NAME DB_PASSWORD DB_USER DB_HOST DB_PORT JWT_SECRET PRIVATE_KEY CONTRACT_ADDRESS BLOCKCHAIN_RPC_URL
ln -s "$src/forensic-ai" forensic-ai
for dir in backend frontend runtime; do
  (cd "$dir" && npm ci --no-audit --no-fund)
done
mkdir -p runtime/state
node -e 'for (const x of ["ganache","solc","pdfkit"]) require("./runtime/node_modules/"+x)'
./forensic-ai/bin/python3 -m compileall -q ai-engine runtime
find backend/src backend/scripts runtime -path '*/node_modules' -prune -o \( -name '*.js' -o -name '*.cjs' \) -print0 | xargs -0 -n1 node --check
(cd frontend && VITE_API_URL=http://127.0.0.1:15000/api npm run build)
./forensic-ai/bin/python3 runtime/test_pipeline.py
node --test runtime/test_*.cjs
mkdir -p backend/uploads
cp -a --reflink=auto "$src/backend/uploads/." backend/uploads/
chmod -R go-rwx backend/uploads
./forensic-ai/bin/python3 runtime/clone.py "$src"
node runtime/key.cjs
mv -T "$tmp" "$dest"
echo "Installed in $dest"
cd "$dest"
exec ./run-demo.sh
