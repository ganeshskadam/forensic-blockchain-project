# Academic demo access checks

The database permits four role names. The current case, evidence and custody API supports two operational roles.

| Operation | Admin | Investigator | Forensic analyst and legal staff |
|---|---|---|---|
| Create a case or assign an investigator | Yes | No | No |
| Read case evidence, verify or repeat screening | Yes | Assigned cases | No |
| Record or verify custody | Yes | Assigned cases | No |
| Master audit and encrypted evidence report | Yes | No | No |

Public registration creates investigators. Assignment accepts investigators only. Do not present analyst or legal staff as functioning dashboards.

Run `node --test runtime/test_*.cjs` from the installed demo. Route tests stub controllers. They verify middleware placement and role decisions. The session test simulates HTTP errors.

For a live check, use separate browser sessions with synthetic records. Confirm the assigned investigator can view evidence and custody history. Confirm an unassigned test investigator cannot see the case. Verify the administrator can still access audit reports. Sign out between accounts. Keep passwords, tokens and evidence outside Git.

An expired token or changed account should return the user to login on the next authenticated API request. Ordinary permission denials should leave the session active.

Record historical receipt discrepancies separately from new transactions. Preserve original references and unlinked files for review. A REVIEW_REQUIRED audit needs a documented disposition before release.
