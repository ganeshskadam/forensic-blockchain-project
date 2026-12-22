#!/usr/bin/env bash
set -euo pipefail
umask 077
src=$(cd "$(dirname "$0")" && pwd -P)
cd "${1:-$HOME/forensic-demo-v2}"
[[ $PWD != "$src" && -f run-demo.sh && -d runtime/state && -x forensic-ai/bin/python3 ]] || exit 1
python3 - <<'PY'
import socket
for port in (18545,15000,15173):
    with socket.socket() as sock:
        if sock.connect_ex(('127.0.0.1',port)) == 0:
            raise SystemExit('Stop the demo before updating.')
PY
files=(
backend/src/middleware/uploadMiddleware.js
backend/src/services/custodyReferences.js
frontend/src/components/EvidenceName.jsx
frontend/src/components/filename.mjs
frontend/src/components/ReviewDesk.css
runtime/test_display.cjs
ai-engine/save_versioned_analysis.py
ai-engine/run_verified.py
backend/src/services/forensicAIService.js
backend/src/services/analysisHistory.js
runtime/test_pipeline.py
backend/src/controllers/authController.js
backend/src/controllers/caseAssignmentController.js
backend/src/routes/authRoutes.js
backend/src/routes/evidenceRoutes.js
backend/src/services/reviewList.js
backend/src/services/adminCode.js
frontend/src/components/AdminSecurity.jsx
runtime/test_approval.cjs
frontend/src/App.jsx
frontend/src/components/AnalysisHistory.jsx
frontend/src/components/ReviewDesk.jsx
runtime/admin_answer.py
runtime/test_report.cjs
runtime/test_roles.cjs
runtime/test_review.cjs
runtime/test_replay.cjs
backend/scripts/verifyJournalReplay.js
)
backup=$(mktemp -d "$HOME/forensic-review-backup-XXXXXXXX")
echo "Code backup: $backup"
for file in "${files[@]}"; do
  [[ -f "$src/$file" && ! -L "$file" && $(realpath -m "$file") == "$PWD/$file" ]] || exit 1
  if [[ -f "$file" ]]; then cp --parents -p "$file" "$backup/"; fi
done
changed=()
rollback(){
  for file in "${changed[@]}"; do
    if [[ -f "$backup/$file" ]]; then cp -p "$backup/$file" "$file"; else rm -f -- "$file"; fi
  done
  echo "Source rollback completed."
}
trap rollback ERR
trap 'rollback; exit 130' INT TERM
for file in "${files[@]}"; do
  changed+=("$file")
  install -m 600 "$src/$file" "$file"
  if [[ $file == backend/*.js ]]; then node --check "$file"; fi
done
node --test runtime/test_*.cjs
./forensic-ai/bin/python3 runtime/test_pipeline.py
VITE_API_URL=http://127.0.0.1:15000/api npm --prefix frontend run build
trap - ERR INT TERM
echo "Reviewer update completed."
