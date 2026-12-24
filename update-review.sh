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
grep -q "node backend/scripts/workspaceMigration.js" run-demo.sh || { echo "Upgrade the demo with the full v1.1 installer first."; exit 1; }
files=(
backend/src/services/legacyReviews.js
backend/src/services/recoveryHistory.js
backend/src/services/recoveryReport.js
database/migrations/025_legacy_reviews.sql
frontend/src/components/LegacyReviews.jsx
frontend/src/components/RecoveryExport.jsx
frontend/src/components/RecoveryHistory.jsx
frontend/src/components/auditOverview.mjs
runtime/recovery9.py
runtime/test_rc9_export.cjs
runtime/test_rc9_legacy.cjs
runtime/test_rc9_overview.cjs
runtime/test_recovery9.py
runtime/test_recovery_history.cjs
runtime/offline.py
ai-engine/preview_media.py
backend/src/controllers/evidenceController.js
backend/src/services/auditFindings.js
backend/src/services/changePassword.js
backend/src/services/preview.js
backend/src/services/reviewSummary.js
database/migrations/024_review.sql
frontend/src/components/AccountTools.jsx
frontend/src/components/CaseActivity.jsx
frontend/src/components/ReviewSummary.jsx
frontend/src/components/auditEvents.mjs
frontend/src/pages/MasterAudit.jsx
runtime/test_formats.cjs
runtime/test_preview_guard.cjs
runtime/test_rc2.cjs
runtime/test_rc3.py
runtime/test_rc6.cjs
runtime/test_rc7.cjs
runtime/test_rc8.cjs
backend/scripts/workspaceMigration.js
database/migrations/023_workspace.sql
backend/src/controllers/workspace.js
backend/src/controllers/custodyController.js
backend/src/middleware/authMiddleware.js
backend/src/routes/caseAssignmentRoutes.js
backend/src/routes/casesRoutes.js
frontend/src/App.css
frontend/src/components/Workspace.jsx
frontend/src/components/registry.mjs
frontend/src/components/Sidebar.jsx
frontend/src/components/Topbar.jsx
frontend/src/pages/Dashboard.jsx
frontend/src/pages/Cases.jsx
frontend/src/pages/CaseDetails.jsx
runtime/test_workspace.cjs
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
backend/src/services/authenticator.js
backend/src/services/emailChange.js
backend/src/services/employeeRegistry.js
backend/src/services/enrollment.js
backend/src/services/personalMail.js
backend/src/services/personalPdf.js
backend/src/services/secondFactor.js
backend/src/services/securityOverview.js
database/migrations/026_employee_registry.sql
database/migrations/027_enrollment.sql
database/migrations/028_authenticator.sql
frontend/index.html
frontend/public/favicon.svg
frontend/public/forensichain.png
frontend/src/auth/ProtectedRoute.jsx
frontend/src/components/Authenticator.css
frontend/src/components/Authenticator.jsx
frontend/src/components/Directory.css
frontend/src/components/Directory.jsx
frontend/src/components/DocumentLab.css
frontend/src/components/DocumentLab.jsx
frontend/src/components/EmailChange.jsx
frontend/src/components/EmployeeRegistry.css
frontend/src/components/EmployeeRegistry.jsx
frontend/src/components/ImageLab.css
frontend/src/components/ImageLab.jsx
frontend/src/components/Layout.jsx
frontend/src/components/PersonalPDF.jsx
frontend/src/components/QuickFind.jsx
frontend/src/components/SecurityOverview.css
frontend/src/components/SecurityOverview.jsx
frontend/src/components/Spectrum.jsx
frontend/src/components/VideoLab.css
frontend/src/components/VideoLab.jsx
frontend/src/components/Wave.css
frontend/src/components/Wave.jsx
frontend/src/components/directory.mjs
frontend/src/components/documents.mjs
frontend/src/components/imageLab.mjs
frontend/src/components/quickMatches.mjs
frontend/src/components/spectrum.mjs
frontend/src/components/videoMarkers.mjs
frontend/src/components/wave.mjs
frontend/src/main.jsx
frontend/src/pages/Access.css
frontend/src/pages/Access.jsx
frontend/src/rc10.css
runtime/check_enrollment.cjs
runtime/check_security_overview.cjs
runtime/gmail.py
runtime/setup_authenticator.cjs
runtime/test_admin_offline.cjs
runtime/test_change_wave.cjs
runtime/test_directory.cjs
runtime/test_documents.cjs
runtime/test_enrollment.cjs
runtime/test_factor.cjs
runtime/test_image_lab.cjs
runtime/test_image_preview.py
runtime/test_mail_template.py
runtime/test_personal_pdf.cjs
runtime/test_rc10_ui.cjs
runtime/test_registry.cjs
runtime/test_security_overview.cjs
runtime/test_spectrum.cjs
runtime/test_video_lab.cjs
runtime/test_video_preview.py
validate-rc10.sh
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
  install -D -m 600 "$src/$file" "$file"
  if [[ $file == backend/*.js ]]; then node --check "$file"; fi
done
node --test runtime/test_*.cjs
./forensic-ai/bin/python3 runtime/test_recovery9.py
./forensic-ai/bin/python3 runtime/test_pipeline.py
./forensic-ai/bin/python3 runtime/test_rc3.py
VITE_API_URL=http://127.0.0.1:15000/api npm --prefix frontend run build
trap - ERR INT TERM
echo "Reviewer update completed."
