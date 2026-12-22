# Kali recovery check · 22 December 2026

## Result

A separate local restore preserved all seven measured database counts and the two sampled transaction receipts. The master audit remains **REVIEW_REQUIRED**. This comparison uses the operator's terminal results. Matching counts and module statuses alone cannot establish that every row or finding is identical.

| Metric | Original | Restored |
|---|---:|---:|
| Users | 20 | 20 |
| Cases | 13 | 13 |
| Evidence | 85 | 85 |
| Custody events | 80 | 80 |
| Screening versions | 86 | 86 |
| Registration journals | 18 | 18 |
| Custody journals | 11 | 11 |

The backup verifier checked 185 files. PostgreSQL created a separate database through the administrator fallback. The ledger process ran from the restored directory. After restart and again after restore, chain 31337 reached block 166. Registration at block 165 and custody at block 166 retained their successful status, transaction hash, block number, block hash and destination contract. The test used the same laptop and existing application dependencies. A clean-machine recovery remains untested.

## Findings to retain

Both audits returned exit code 2. Evidence and custody recovery inspections passed. All 12 preservation checks passed with zero incomplete journals, zero failed modules and zero execution errors. The restored JSON and text reports matched their SHA256SUMS manifest.

| Module requiring review | Follow-up |
|---|---|
| Historical evidence | Preserve invalid digests and file mismatches. Compare against independently retained originals before making any disposition. |
| Custody integrity | Keep historical and reconstructed references separate. A replay receipt establishes a local replay only. |
| Registration journal | Check historical transaction references against the source deployment and any retained receipts. |
| Custody journal | Ten mismatches were already present in the earlier backup comparison. Preserve both references for investigation. |
| Analysis consistency | 82 distinct items have screening history. EV002 and EV003 have invalid registered hashes. EV005 has a file mismatch. Keep all three out of verified screening. |

Screening is rule-based. A low risk score cannot establish authenticity. Keep original files, journals, backup secrets and detailed reports private.

## Repeat the check

1. Stop writes and stop the demo with Ctrl+C. From the installed demo run `./forensic-ai/bin/python3 runtime/offline.py backup`. Keep the exact printed directory offline.
2. Run `./forensic-ai/bin/python3 runtime/offline.py verify-backup "$BACKUP"` and then `./forensic-ai/bin/python3 runtime/offline.py restore "$BACKUP"` with BACKUP set to that directory.
3. Start only the printed restore directory with `./run-demo.sh`. Check the database name and ledger working directory before comparing counts and receipts.
4. In the restored backend run `node scripts/masterForensicAudit.js`. Record the exit code. In the printed report directory run `sha256sum -c SHA256SUMS`. Compare individual findings with the source report before closing discrepancies.
5. Stop the restored demo before restarting the original. Keep the backup and restore isolated.
