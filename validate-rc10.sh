#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "${1:-$HOME/forensic-restored-c9860e2330}"
unset JWT_EXPIRES_IN DB_NAME DB_USER DB_PASSWORD DB_HOST DB_PORT PORT CONTRACT_ADDRESS PRIVATE_KEY BLOCKCHAIN_RPC_URL JWT_SECRET INIT_REPLICA
export NODE_ENV=development
[[ -x forensic-ai/bin/python3 && -f backend/.env && -f runtime/state/database ]] || { echo 'Expected an installed demo directory.'; exit 1; }
echo '===== RC10 validation · disk space ====='
df -h .
./forensic-ai/bin/python3 - <<'PY'
from pathlib import Path
from dotenv import dotenv_values
import socket
cfg=dotenv_values("backend/.env")
db=cfg.get("DB_NAME","")
if not db.startswith("forensic_demo_") or db!=Path("runtime/state/database").read_text():
    raise SystemExit("Database does not match local demo state")
for port in (18545,15000,15173):
    with socket.socket() as s:
        s.settimeout(2)
        if s.connect_ex(("127.0.0.1",port)):
            raise SystemExit("Keep ./run-demo.sh running in the first terminal. Wait until all three services are ready.")
PY
echo '===== RC10 source comparison ====='
drift=0
sha256sum --quiet -c - <<'CHECKSUMS' || drift=1
baa34fb4c511f1866cd13cdc5a3cab3adff26f558f381568d4e66a72285f810e  ai-engine/preview_media.py
2ecc730b71772cde9fdfa14de2a84261789033d051b629c20e8d984530dfbf2b  backend/scripts/workspaceMigration.js
ba512be4a6bb8bef6c7ab9c68475b1cfa748519a93bb055a888c3a22cf1adce6  backend/src/controllers/authController.js
a8496104140608a87f0708484137c5fca352f93b8097dc4df00edf03e9c0c4cd  backend/src/routes/authRoutes.js
801614923c7124e87b51732ce95fb7da09ffe9687687bf7c3506a3c507f40f5d  backend/src/services/authenticator.js
4635239a65b9fe607f5723a7b6e2ad5bc38281bdba186a2cbd8029b1b628cf5f  backend/src/services/emailChange.js
9939ce72054a0027779a86b867b68282bf795ce4b96b22ccafb7bb4798aa8976  backend/src/services/employeeRegistry.js
fbcfab5d9e115f8f83d1b8d7c34104438e5da7bb0174d9cf5f816ae7d7b657ec  backend/src/services/enrollment.js
63fc70d021ddadbe24141a9e0c8b14556cb80e535d66b69e1f796831973b27d4  backend/src/services/personalMail.js
b5c4001edb9961dc6211a22f1bb276ae94788afaf5c95cc71268851686fdfdad  backend/src/services/personalPdf.js
d852f4f5aef036b6fbf02161059e0af2120764c8deae6691b83fb619ef928737  backend/src/services/preview.js
26680a487486e6278238c45dcd7c8c58eaf9ab66152e5e34bf576719cfbe2bbe  backend/src/services/secondFactor.js
6d20aebde85ba398384cf5e1e904f126dc88e75680fedc362905300d4abe8d81  backend/src/services/securityOverview.js
ac65b86124d147b69e2f36604952cb34ee1bde27f811536661ae8e655f4c46d7  database/migrations/026_employee_registry.sql
fc58c0c91d02d016f0751e2c4ddce2c8cae73b849fa5ee217a7c52b32e4b972b  database/migrations/027_enrollment.sql
c47077fc9e6260f8b827816fbb2ba3a15cd838565ea4533cd81492710f0faa52  database/migrations/028_authenticator.sql
09ad9e96efe309673c47c6d6a78516100dd2c32dc262fbb4587bef5d35575d98  frontend/index.html
1bd6d21ff7b0f72e45c07912852853c85bc09ab60e68303b79185aa76109e66d  frontend/public/favicon.svg
bdfe5ac5b8d2b24e4b0fe9da918a1e7b5f22868ff6d7f405e93ee4dd4f1c3dda  frontend/public/forensichain.png
75c73135d23c8782b612bc9904fb7f86a8572a519532e7808782910a0fecfb94  frontend/src/App.jsx
a4b9ee5d6dc17399ce4deb315054acadf52df9f4e28e85ae855572605c5986e2  frontend/src/auth/ProtectedRoute.jsx
9e4ff2498ca65de59334e0b65f892fa2b5d97a42ce10d865373b90b2f832c703  frontend/src/components/AccountTools.jsx
8c8c5ec649946f37b768c6f86b30ea3471c979e35fc04458ecf252b0a7d57d12  frontend/src/components/AnalysisHistory.jsx
8c262a964800a9a593c5f2102b1710e3d06432a1a0c81652913197381bfdc4c2  frontend/src/components/Authenticator.css
607027831ff9d9c8102b26440a0a5b67f8fb5b961e7462e47eb046e9d023430d  frontend/src/components/Authenticator.jsx
0e8bea05f9fc80dc5b74ce7d40365ca298f4dde922f128ef64c9467f2832ad6c  frontend/src/components/Directory.css
9b8332eb4d2ebb63896064c4679b41b87055a1722c59637e664bbded1cb0db83  frontend/src/components/Directory.jsx
824c66f0df6fda8c53f8aa4f40179359709896db9af1d4eb6e4f5b83c3f2aa3d  frontend/src/components/DocumentLab.css
69af44116501bf358eed602b3952a02e063f64d9f75d758edb9697c6f706dd09  frontend/src/components/DocumentLab.jsx
0f3a367f86dc7c82608f01d5d58ffdc72daff2c538e88afa4c2c6591b049e28b  frontend/src/components/EmailChange.jsx
cba5ed149e5502d054efd188d8b4982deef7d5e75b8d663395fdf2d240c95963  frontend/src/components/EmployeeRegistry.css
fe7ad2ca5f496efa31f0cebddd858695a4c095652284269e7c8d5955db31facb  frontend/src/components/EmployeeRegistry.jsx
c249204696be15786a1902915cf7abd1c61c02a918d4223c0e8b9fbc7d198305  frontend/src/components/ImageLab.css
ade9a16c22335d56c1e64d8da5d477a32c8a93d02663f798905d2bdcac10dd64  frontend/src/components/ImageLab.jsx
053376a4e14d66e4a4ee1e3d4d6106ae917e406f585293b8fc7b7735845d9fe1  frontend/src/components/Layout.jsx
6a242275d2759cf36c0cc81d5e9b5d23b1dd730770ceabb289f0181cd6c115b6  frontend/src/components/PersonalPDF.jsx
0e09c832a30ebfd232767a2f0d9649e23701729d999efd6fc25187f06b8033b3  frontend/src/components/QuickFind.jsx
b14a6992bbea4e14ca20cf839791430748ebd1d541995f4fe11c34ce441b7bc1  frontend/src/components/ReviewDesk.jsx
2d02217fa70990d9c1a0d08a9ab61f693391f7177e2af520d38279f08dc83080  frontend/src/components/SecurityOverview.css
056331abb9c5cb12d6d351f1ce1f5d6ca86f8f4c51a8a704fdfd383202b8c201  frontend/src/components/SecurityOverview.jsx
d03958fe0b722f2e23fde01f21180dc70b9797c6a5f6487d743fa909b8e45a79  frontend/src/components/Sidebar.jsx
c8a6d462adbdd51465f8cecbd44fa8fa02568146bc45ae6c4bcdf7369511edcc  frontend/src/components/Spectrum.jsx
eb11454ff001c530344a51952d75c9004ed0a8c8f1f75690fe56ddad6d3229e3  frontend/src/components/Topbar.jsx
f802ab9802f7ecb8e0981b91a86e080bd8614ca5f05cdf01a9f039335b0c78c1  frontend/src/components/VideoLab.css
b6c9e7fcca46d4c85c5e60c90c90c2fd81e18f796c4f8be3d941bd421791c804  frontend/src/components/VideoLab.jsx
5bae8ef21b58b8f91e8fb3eff32647eced34300d9fc5c8d436f083857a990ab9  frontend/src/components/Wave.css
046ab4d77e96560c6483e55fcb1fd8eca59040e38c61ff03e2ed64bc6d72bdf4  frontend/src/components/Wave.jsx
94555701e22460dc5db6e1e0b0502c1b60be27650f1c7ac2c873af7e71544a13  frontend/src/components/directory.mjs
91956618a9b0433c4c5fed439d2b9fe0e53868de7dbd950b1c52c723aaabb523  frontend/src/components/documents.mjs
7e82fb643d25a5c967182c5faa5415b983f0877a8775450b294e2a9a788fbfb9  frontend/src/components/imageLab.mjs
f75604ad7ef2d4537fe92ee42870eeff1512553f3afd7f6e932a7974b68d6e2a  frontend/src/components/quickMatches.mjs
014c2cbf203df8940ee9ca620742bad5697cf88683d36888e1c98753f6640e8d  frontend/src/components/spectrum.mjs
ee5318638d171f03ba98bb8b9bd22c2683f960f12587d0607adc81edd8b12d51  frontend/src/components/videoMarkers.mjs
8f5cfe93587d46e28eb7231a891e829d4b13b35037d0eef01893e15dae688fb8  frontend/src/components/wave.mjs
19cc1256333b8ad5464df03fc01e38526abf585ab7037bf4368864a70bc3f358  frontend/src/main.jsx
b54389e8b2bea7bb1537eaa4693cfa5a9d74efe5185536c74015b04061824abb  frontend/src/pages/Access.css
abe0514074a0b16f6337d1dd59f2369fa013f21632de5ea76593f714c371e07b  frontend/src/pages/Access.jsx
d612d06226aadd9554fe91fc32a2f28c9e0b06a7d0bb0bb78d5bcb742096a06b  frontend/src/pages/Dashboard.jsx
5a2a597a2751283250e0187cac53f9f34f0f6407b344786738ed4e12ad9cef5c  frontend/src/rc10.css
291becc523ef4d385601913a2e8c9155de2b8bfe43eaf14b54a3e19ef493cb05  runtime/check_enrollment.cjs
902bed5bc843637b49464c5da1bc458b3e2bc7fbbc7d88d700a28f230c1d8690  runtime/check_security_overview.cjs
3aed4eac19873fc0911a8de8867aa9ba9241a92b2013f1c9dbf1bc4eb3096914  runtime/gmail.py
9e1769f682be89431072a74a5e9393653fc265a39c23e89a1751c2335fa94a80  runtime/setup_authenticator.cjs
9826b79e71dfa17abb629e5d60a816df0fa38f4ee931dc1490bda3bf3fa33ec1  runtime/test_admin_offline.cjs
8e7fac15814032aa2975097259162a10e0c2450f4466f465e6697880a9897535  runtime/test_change_wave.cjs
40ee9a3275c6f812bf175b6e00fb1a02d8c1d71f90b046a7b6e207568bb3d31d  runtime/test_directory.cjs
2438b6f73ab920111958202055176599c49e321dddd67676a1d6ee241b4b0125  runtime/test_documents.cjs
77eb8394e22a01a85185c9acffae9c4a4e8fd85ca94dd65f339c8be94f7087f8  runtime/test_enrollment.cjs
03df8f14f34fd2b101b56e24c183fae271ca78e5492ba602c762e9f97696effd  runtime/test_factor.cjs
2b75b10807248248237b36fc07cbf86a461eb57a81bef1e0ee3f565f395ead2a  runtime/test_image_lab.cjs
0ee0907f3ad7e01961bda475b37d4786579d24677fa9b6efcc8ed0920864fd10  runtime/test_image_preview.py
57f03e0e223860ac709e14b5b5847c26a4675c38817b2f94fec1334b6c060949  runtime/test_mail_template.py
4910bda5e0f79fa5e34b156bdc0cb0e4b2046b4576a65b0cc88ecdf0aad4e9ef  runtime/test_personal_pdf.cjs
1f8c134f599e619400d31b89cf7f1b63c2cf384bfc1f1777dba96a5432d033d1  runtime/test_rc10_ui.cjs
f0f9e0f2bd51af0a71c24749aeaa6f09cbdd0ca29bdfa10e4054717c663d0b0a  runtime/test_registry.cjs
6c557b7ed93be10bbc63c03eed2f48939b6e13457255f80292f51452170eb119  runtime/test_review.cjs
2f47bc76f746de44a395811717d54ccba76cb66347dffefe78279c149dc9dac9  runtime/test_security_overview.cjs
7589b1f1d358fbfcb130d581fe08bdf41e201218a1622bd51cdf306797c1ec3e  runtime/test_spectrum.cjs
d259ae5ac6236247e69c8365a403555d7213c497b327d749bdef9e762dda40fd  runtime/test_video_lab.cjs
e7a0059105f31b87200b85dcbbfca8f6927a4f80e9cbb106861ca10572081560  runtime/test_video_preview.py
CHECKSUMS
if ((drift)); then echo 'SOURCE REVIEW REQUIRED. Check differences before releasing.'; else echo '80 RC10 source files match.'; fi
logs=$(mktemp -d "$HOME/forensichain-validation.XXXXXXXX")
echo "Private local logs in $logs"
failed=0
run_check(){
  local name=$1
  shift
  if "$@" >"$logs/$name.log" 2>&1; then echo "PASS $name"; else echo "FAILED $name · see private log"; failed=1; fi
}
run_check authenticator node runtime/setup_authenticator.cjs
run_check overview node runtime/check_security_overview.cjs
run_check node node --test runtime/test_*.cjs
grep -E '(ℹ (pass|fail|skipped)|^# (pass|fail|skipped))' "$logs/node.log" || true
./forensic-ai/bin/python3 - "$logs/node.log" <<'PY' || failed=1
import re,sys
text=open(sys.argv[1]).read()
names="jpg jpeg png webp heic heif pdf wav mp3 m4a aac flac ogg opus mp4 mov txt log csv json docx xlsx pptx".split()
missing=[n for n in names if not re.search(r"(?:✔|^ok [0-9]+ -) Preview \."+n+r"\b(?!.*# SKIP)",text,re.M)]
print("Preview formats passed",len(names)-len(missing),"/",len(names))
if missing: raise SystemExit("Check these formats: "+", ".join(missing))
PY
for f in runtime/test_*.py; do
  name=$(basename "$f" .py)
  run_check "$name" ./forensic-ai/bin/python3 "$f"
  if grep -q 'skipped=' "$logs/$name.log"; then echo "SKIPPED TESTS in $name"; failed=1; fi
done
run_check build env VITE_API_URL=http://127.0.0.1:15000/api npm --prefix frontend run build -- --outDir "$logs/build"
echo '===== Read-only master audit · keep the demo idle ====='
cd backend
rc=0
node scripts/masterForensicAudit.js >"$logs/audit.log" 2>&1 || rc=$?
if [[ $rc != 0 && $rc != 2 ]]; then echo 'Audit failed. Check audit.log locally.'; exit 1; fi
../forensic-ai/bin/python3 - "$logs/audit.log" "$rc" <<'PY'
import hashlib,json,re,sys
from pathlib import Path
matches=re.findall(r"^Report directory: (.+)$",Path(sys.argv[1]).read_text(),re.M)
if len(matches)!=1: raise SystemExit("Missing new report path")
folder=Path(matches[0]).resolve()
if folder.parent!=Path("audit-reports").resolve() or not folder.name.startswith("FORENSIC-AUDIT-"): raise SystemExit("Unexpected report location")
expected=[hashlib.sha256((folder/name).read_bytes()).hexdigest()+"  "+name for name in ("report.json","report.txt")]
if (folder/"SHA256SUMS").read_text().splitlines()!=expected: raise SystemExit("Report checksum mismatch")
r=json.loads((folder/"report.json").read_text())
checks=r["system_checks"]
print("Report checksums OK",folder.name)
print("Audit",r["overall_status"],"· preservation",sum(v is True for v in checks.values()),"/",len(checks))
for m in r["modules"]: print(m["name"],m["status"])
if (r["report_id"]!=folder.name or r["mode"]!="READ ONLY" or len(checks)<12 or
    not all(v is True for v in checks.values()) or len(r["modules"])!=7 or
    any(m["status"] not in ("PASS","REVIEW_REQUIRED") for m in r["modules"]) or
    r["overall_status"]!={"0":"PASS","2":"REVIEW_REQUIRED"}[sys.argv[2]]):
    raise SystemExit("Audit status or preservation check failed")
PY
if ((failed)); then echo 'VALIDATION FAILED'; exit 1; fi
if ((drift || rc==2)); then echo 'REVIEW REQUIRED · keep findings open'; exit 2; fi
echo 'VALIDATION PASSED'
