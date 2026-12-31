# Known Limitations

## Forensic screening

The screening engine uses deterministic rules and
heuristic measurements.

It is not a trained deepfake detector, authenticity
certification system or calibrated probability model.

Preview transformations may affect measurements.
Exact-match rules may miss modified copies.

Controlled benchmark results do not establish
performance on unseen real-world evidence.

## Historical provenance

The restored demonstration contains 85 evidence records
and 80 custody records.

- 82 evidence files passed physical hash and size checks.
- 85 current blockchain evidence hashes and receipts
  were verified.
- Three legacy evidence records require integrity review.
- Original historical receipts remain unavailable
  for most replayed records.
- Historical custody and transaction journals
  retain unresolved provenance findings.
- Legacy analysis records require interpretation.

Current replica verification does not establish the
validity of unavailable original transactions.

Never rewrite historical records to obtain a passing audit.

## Blockchain trust

The local ledger is controlled by the demonstration
operator. It is not an independently governed network.

Ganache 7.9.2 has unresolved security findings.
A maintained runtime migration requires separate testing.

Do not migrate the original ledger without establishing
the effect on blocks, receipts and historical provenance.

## Dependency security

Known findings remain in backend dependencies,
blockchain development tooling, runtime dependencies
and Pillow.

Pillow 13.0.0 retains CVE-2026-137940 with no fix
reported in the development audit.

The inspected application source contained no direct
ImageMath usage, but complete non-reachability has
not been established.

The Solidity tmp dependency remains at 0.0.33.

## Installation

The existing installer requires an authorized local
source installation and PostgreSQL environment.

The updated installer archives committed Git content
and creates an independent Python environment.
It supports source-only verification and optional
installation without automatic startup.

Independent Python installation and regression passed
on the development machine.

Source-only installer acceptance passed on the development
machine. Separate clean-machine verification, actual database
cloning and full backup restoration remain pending.

## Operational restrictions

Single-process local academic demonstration only.

No public deployment, legal certification, production
security assurance or operational forensic readiness
is claimed.
