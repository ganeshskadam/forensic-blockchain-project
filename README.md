# ForensiChain

Blockchain-Based Digital Forensic Evidence Management

Academic final-year project using React, Express,
PostgreSQL, Solidity/EVM and Python rule-based
multimedia forensic screening.

## Release status

**v1.1.0-rc.13 — Academic demonstration candidate**

This release candidate is intended for restricted,
authorized local demonstrations only.

It is not approved for production, public deployment,
operational forensic investigations or legal certification.

## Features

- Case assignment and role-based evidence access.
- SHA-256 evidence registration and integrity verification.
- Evidence and custody transaction journals.
- Persistent local EVM ledger with checkpoint validation.
- Image, audio, video, document and metadata screening.
- Versioned analysis history and manual reanalysis.
- Batch screening and evidence inspection workspaces.
- Rule-based findings and forensic report summaries.
- Protected PDF and text reports with SHA-256 manifests.
- Read-only master audit and offline recovery tools.

## Technology stack

- React and Vite
- Node.js and Express
- PostgreSQL
- Solidity 0.8.28 and Ethereum-compatible local ledger
- Python forensic screening engine 2.11.0
- Screening rules version 1.13

## Verification

Development verification recorded:

- 95 Python tests passed.
- 179 Node.js tests passed.
- 22 smart contract tests passed.
- 23 supported preview formats checked.
- 348 controlled benchmark evaluations across 14 categories.
- 12 of 12 evidence preservation checks passed.

These results do not establish real-world forensic
accuracy, comprehensive security or production readiness.

## Documentation

- [RC13 release notes](docs/v1.1-rc13.md)
- [Known limitations](docs/known-limitations.md)
- [Architecture](docs/architecture.md)
- [Existing demonstration guide](docs/demo-guide.md)
- [Historical recovery findings](docs/recovery-check.md)
- [Access validation](docs/access-validation.md)
- [Changelog](CHANGELOG.md)
- [Security policy](SECURITY.md)

## Access and evidence protection

Administrators manage users and assignments.
Investigators work on assigned cases.
Assigned forensic analysts can repeat screening.
Legal staff have read-only review access.

Use only authorized demonstration data.

Never publish evidence files, database dumps, credentials,
private keys, authenticator secrets or private audit reports.

## Disclaimer

Screening results are heuristic indicators, not proof
of authenticity, manipulation, AI generation or guilt.

The local blockchain is controlled by the demo operator.
Replayed transactions cannot establish the validity
of unavailable original historical receipts.

Known security and historical provenance findings remain
open. Independent Python installation and regression passed.
Source-only installer acceptance passed on December 31, 2026.
