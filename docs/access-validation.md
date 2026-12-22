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

## Full-access account approval

Open Users → Admin security and enter your administrator password.
To rotate an existing code, also enter the old code. Generate a code,
save it privately, then confirm and activate within five minutes.
Activation takes effect immediately. Only a digest is stored in backend/.env.
The previous code stays active until replacement. Do not share the code
or screenshots of it. The demo runs a single local Express process.

For lost-code recovery only, stop the demo and run
`./forensic-ai/bin/python3 runtime/admin_answer.py` in a private terminal
on the trusted host. Enter the existing administrator ID and restart
the demo after rotation. Anyone controlling the host configuration can
replace this value. Protect offline backups too.

Only new administrator creation requires this answer and the acting
administrator's password. Five failed attempts in a 15-minute window
block additional approvals for that account until the window ends.
The counter resets on process restart. These are two knowledge checks,
not independent authentication factors.
