# Academic demo access checks

The database permits four role names. Admins and investigators use the main interface. Analysts and legal staff use a separate assigned-evidence view.

| Operation | Admin | Investigator | Forensic analyst and legal staff |
|---|---|---|---|
| Create a case or assign an investigator | Yes | No | No |
| View evidence summaries and screening history | Yes | Assigned cases | Assigned cases |
| Repeat screening | Yes | Assigned cases | Analyst only, assigned cases |
| View custody timeline | Yes | Assigned cases | Assigned cases |
| Record or verify custody | Yes | Assigned cases | No |
| Master audit and encrypted evidence report | Yes | No | No |

Public registration creates investigators. Admins can create all four roles under Users → Create user. Administrators have access to every case. For the other roles, admins can create accounts and assign them in Assign Cases. Legal staff have read-only review access. Both reviewers see the registered digest and selected custody fields. Neither gets the raw files or admin report endpoint.

Run `node --test runtime/test_*.cjs` from the installed demo. Route tests stub controllers. They verify middleware placement and role decisions. The session test simulates HTTP errors.

For a live check, use separate browser sessions with synthetic records. Confirm the assigned investigator can view evidence and custody history. Confirm an unassigned test investigator cannot see the case. Verify the administrator can still access audit reports. Sign out between accounts. Keep passwords, tokens and evidence outside Git.

An expired token or changed account should return the user to login on the next authenticated API request. Ordinary permission denials should leave the session active.

Record historical receipt discrepancies separately from new transactions. Preserve original references and unlinked files for review. A REVIEW_REQUIRED audit needs a documented disposition before release.
