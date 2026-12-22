# Blockchain-Based Digital Forensic Evidence Management

Academic final-year project using React, Express, PostgreSQL, Solidity/EVM and Python rule-based multimedia forensic screening.

## Release candidate: persistent local demonstration

The persistent demo creates an isolated copy of the existing Kali project data and a new local blockchain. Existing evidence and transaction references remain unchanged. The initial replay is explicitly documented. Historical ledger receipts cannot be recovered from PostgreSQL alone.

See [installation, startup, backup and testing](docs/demo-guide.md) and [architecture](docs/architecture.md).

### Features

- Case assignment and role-based evidence access
- SHA-256 registration and integrity verification
- Evidence and custody transaction journals
- Persistent local EVM ledger with checkpoint/receipt validation
- Image, audio, video, document and metadata screening
- Append-only analysis versions and manual reanalysis
- Protected forensic PDF and text reports with SHA-256 manifest
- Read-only master audit and offline orphan review

The screening score is heuristic and cannot establish authenticity, AI generation or guilt. The local ledger is controlled by the demo operator. No claim of production or legal certification is made.

## Status

See the [Kali recovery results and outstanding findings](docs/recovery-check.md). The administrator manages users and assignments. Investigators work on assigned cases. Assigned forensic analysts can repeat screening. Legal staff have read-only review access.

Release candidate for academic demonstration. Run the acceptance checklist against your local database and evidence files before tagging a final 1.0.0 release. Preserve all historical integrity findings.
