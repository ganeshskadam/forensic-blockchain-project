# ForensiChain demonstration guide

## RC13 installer update

The updated installer requires a clean Git checkout
and creates an independent Python environment.

Tested development versions:

- Python 3.13.14
- Node.js 24.18.0
- npm 11.16.0

FFmpeg, FFprobe, Poppler, Git and standard Linux tools
are required. PostgreSQL tools are additionally
required for demonstration database cloning.

### Source-only verification

From a clean, committed RC13 checkout:

    bash install-demo.sh --verify-only "$HOME/forensic-rc13-verification"

This mode installs dependencies and runs synthetic
verification without copying evidence, cloning the
source database or launching application services.

### Authorized local demonstration

Stop source application writes before cloning.
Maintain a verified private backup.

    bash install-demo.sh --no-start "$HOME/forensic-blockchain-project" "$HOME/forensic-demo-rc13"

After reviewing the installation results:

    bash "$HOME/forensic-demo-rc13/run-demo.sh"

The destination must not already exist.

Demonstration installation requires a compatible
existing forensic database. This is not a standalone
empty-database bootstrap installer.

Source-only installer acceptance passed on December 31, 2026.
Known dependency security findings remain unresolved.

See [known limitations](known-limitations.md) and
[security policy](../SECURITY.md).

---

## Historical demonstration guide

The following instructions describe the earlier
installer and are retained for historical reference.
Use the RC13 instructions above for the new candidate.

# Forensic demo v2

This is a local academic demonstration for the Kali laptop with commit ec9064ff6d4f0f18bc57eb2a9c125f803dd62150 available locally, migration 022 installed and working backend and frontend dependencies. It uses the original Python environment. It does not change the Git checkout. Local changes after that commit are excluded. Use only authorized demo data.

## Setup

Pause uploads, transfers and other writes in the original app. Check free disk space for a second copy of uploads, dependencies, database dump, database and chain. Keep a separate backup of the original system. Use your normal Linux account with local PostgreSQL running, npm internet access, Node compatible with your existing Vite installation, pg_dump, pg_restore, createdb, curl, flock and the original analysis tools. Run bash install-demo.sh from the release checkout as described below. The installer may request sudo for postgres to create an empty database if the app role lacks CREATEDB. It never grants that role additional privileges.

The setup builds a private folder under your home, checks syntax, runs mock tests, builds the UI, copies uploads, dumps and restores PostgreSQL into a new forensic_demo_* database and creates a fresh signing key and JWT secret. If setup fails, keep the printed private directory and database name for diagnosis. No automatic database removal. Do not post credentials, reports or raw evidence.

## Usage

Run bash ~/forensic-demo-v2/run-demo.sh. Open http://127.0.0.1:15173 and log in with the original demo account as of copying. Keep the terminal open. Stop with Ctrl+C. Never run the original start-dev.sh inside the demo. The local API listens on 15000 and the demo RPC on 18545. The first startup uses Ganache 7.9.2 with a disk database, Solidity 0.8.28 targeting Shanghai, a new contract and a private local test key. It replays database registration and custody entries, stops and restarts the ledger, compares the checkpoint and checks records. Later runs check existing entries without auto-repair. If validation fails, investigate before changing state. Do not delete runtime/state. This is a local test chain and does not provide independent forensic trust.

## Acceptance checklist

1. In a second terminal run bash ~/forensic-demo-v2/check-demo.sh. Keep the console private. Exit 2 indicates review. Check the generated report under backend/audit-reports. Legacy receipts, timestamps and contract addresses may differ. Never edit historical entries to make a check pass.
2. Upload a synthetic text file into an assigned test case. Verify its SHA-256. Open evidence details and check the new screening entry. Run screening again. Verify two distinct IDs and the same file hash. No automatic conversion of legacy analyses occurs. Rule-based results are preliminary, with no calibrated confidence or trained deepfake detection.
3. Check access with an investigator outside that case. The API should deny history and reanalysis. With an admin account export the password-protected audit ZIP and verify its PDF and UTF-8 text. The text copy is authoritative for characters missing in the PDF font.
4. Create a test custody event and record the new transaction hash privately. Stop with Ctrl+C and run the launcher again. Check the same transaction receipt, block and custody entry. Run the audit again. File inventory only lists discrepancies, it never deletes files.
5. Keep the entire demo private. The demo contains a database dump, copied uploads, private settings, account data and chain files. Never push that folder. The downloadable kit includes source changes only. For rollback stop the demo and return to the original project. New demo records do not flow back.

## Limits

This is an isolated demonstration. Original receipts cannot be recovered from a PostgreSQL replay. No public deployment, live GitHub changes, trained model, multi-host coordination, or certification is included. The simulation tests use mocks. Local integration, manual UI checks, chosen dependencies and access policy need verification before use beyond a demo. Dependencies are installed from lockfiles.

## GitHub release checkout

Keep the original checkout and its local startup changes. From the original repository:

```bash
git fetch origin
git worktree add ../forensic-release origin/release/forensic-v1-candidate
cd ../forensic-release
bash install-demo.sh "$HOME/forensic-blockchain-project"
```

Use the resulting demo directory's launcher. The old checkout remains available. The install uses the checked-out commit and the original local PostgreSQL configuration to create a separate database. Do not run the old sync script against a real forensic system. The old Hardhat chain is volatile and cannot recreate original historical receipts. The demo ledger requires no paid service.

## Offline backup and recovery

Stop the demo and wait for the launcher to exit. In the demo folder run:

```bash
./forensic-ai/bin/python3 runtime/offline.py backup
```

It prints the private backup folder. Verify it using its absolute path:

```bash
./forensic-ai/bin/python3 runtime/offline.py verify-backup /path/to/backup
./forensic-ai/bin/python3 runtime/offline.py restore /path/to/backup
```

Restore creates a different directory and database. Run that directory's launcher only after stopping all other demo services. Keep backups secure. The hash manifest detects accidental changes but is not an external signature.

For orphan review, while stopped:

```bash
./forensic-ai/bin/python3 runtime/offline.py orphans
```

After reviewing an unlinked file and its printed hash, explicitly quarantine it using `runtime/offline.py quarantine NAME SHA256` with the Python environment. It verifies the file is still unlinked and matches the digest, then moves it to private quarantine with a manifest. No automatic deletion or movement of registered evidence. Review any failed imports or pending journals before continuing.

## Report integrity

Extract the AES ZIP using an AES-capable archive tool. Check its PDF and text with `sha256sum -c SHA256SUMS`. The copied database and historical provenance distinguish old and replayed transactions. Older evidence may lack verified original receipts; these findings remain open.

## Verification performed in development

- Frontend Vite production build.
- Simulated analysis and authorization tests using fixture records.
- Real local EVM deployment, synthetic registration, custody, process restart, matching block and receipts.
- Local PostgreSQL integration and the full manual role, report, recovery and tamper workflow must still be checked on the laptop using the acceptance checklist.

Ganache is used only as an offline/local academic development ledger, with its existing maintenance limitations. Do not expose it to public networks.
