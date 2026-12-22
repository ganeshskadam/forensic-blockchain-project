# Architecture

```mermaid
flowchart TD
  U["Investigator / administrator"] --> UI["React dashboard"]
  R["Assigned analyst or legal staff"] --> Desk["Review dashboard"]
  Desk --> API
  UI --> API["Express API"]
  API --> PG["PostgreSQL"]
  API --> Files["Private evidence storage"]
  API --> Chain["Persistent local EVM"]
  API --> AI["Python forensic screening"]
  AI --> Files
  AI --> PG
```

## Database relationships

```mermaid
erDiagram
  USERS ||--o{ CASE_ASSIGNMENTS : assigned
  CASES ||--o{ CASE_ASSIGNMENTS : contains
  CASES ||--o{ EVIDENCE : contains
  EVIDENCE ||--o{ AI_ANALYSIS : versions
  EVIDENCE ||--o{ CUSTODY_HISTORY : events
  EVIDENCE ||--o{ ACCESS_LOGS : access
  USERS ||--o{ CUSTODY_HISTORY : acts
  EVIDENCE |o--o{ EVIDENCE_REGISTRATION_JOURNAL : registration
  CUSTODY_HISTORY |o--o{ CUSTODY_TRANSACTION_JOURNAL : transfer
```

Registration and custody journals preserve intent and transaction status during cross-system failures. Blockchain registration stores the evidence hash and the registration-time result (initially pending). Later screening results are appended in PostgreSQL and bound to the verified SHA-256, so the initial on-chain value is not rewritten. Temporary analysis copies are verified before and after processing.

Local replay records hold prior and reconstructed transaction references separately. Subsequent startup checks compare saved block hashes, deployment receipt, runtime bytecode, replica receipts and evidence/custody content. A mismatch stops startup for review.
