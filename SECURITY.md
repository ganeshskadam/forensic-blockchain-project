# Security Policy

## Supported use

ForensiChain RC13 is an academic demonstration candidate.

It is not approved for production deployment, public
network exposure or processing operational forensic evidence.

No production security support or remediation SLA is promised.

## Known security findings

Development dependency audits reported:

| Component | Remaining findings |
| --- | ---: |
| Backend | 2 |
| Frontend | 0 |
| Blockchain tooling | 18 |
| Runtime | 36 |
| Python | 1 |
| Total | 57 |

These are reported package and advisory findings,
not a count of unique CVEs.

The runtime findings include six critical package findings
associated with the Ganache dependency tree.

The absence of an audit finding does not prove security.
The presence of a finding does not establish exploitability
or compromise of existing evidence.

## Operating restrictions

- Use only authorized synthetic or demonstration data.
- Bind the application and ledger to loopback interfaces.
- Do not expose services through tunnels or port forwarding.
- Do not reuse production credentials or signing keys.
- Keep evidence, backups and configuration private.
- Preserve historical integrity findings.
- Do not execute untrusted code or process hostile files
  outside an appropriately isolated environment.

Loopback binding alone does not eliminate security risk.

## Reporting vulnerabilities

Contact the repository maintainer privately.

Use GitHub private vulnerability reporting if enabled.
Do not include credentials, private evidence, database
dumps or sensitive forensic reports in public issues.

Include affected versions, a description of the issue
and safe reproduction information using synthetic data.

## Remediation priorities

- Evaluate a maintained local blockchain runtime.
- Resolve the Solidity tmp dependency safely.
- Update blockchain development tooling.
- Monitor unresolved Python and backend advisories.
- Verify a clean, reproducible installation.


## RC13 restricted-use risk acceptance

On December 31, 2026, the maintainer accepted the
documented residual risks for restricted local academic
demonstrations only.

This decision does not waive remediation requirements
or authorize production deployment, public service
exposure or processing of untrusted sensitive evidence.

The six critical Ganache dependency findings remain open.
