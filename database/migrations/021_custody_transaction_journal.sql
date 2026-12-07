CREATE TABLE IF NOT EXISTS custody_transaction_journal (

    request_id UUID PRIMARY KEY,

    evidence_id VARCHAR(50) NOT NULL
        REFERENCES evidence(evidence_id),

    action VARCHAR(50) NOT NULL
        CHECK (
            action IN (
                'collected',
                'registered',
                'transferred',
                'received',
                'examined',
                'archived'
            )
        ),

    performed_by INTEGER NOT NULL
        REFERENCES users(user_id),

    transferred_to INTEGER
        REFERENCES users(user_id),

    notes TEXT,

    event_hash VARCHAR(64) NOT NULL
        CHECK (event_hash ~ '^[a-f0-9]{64}$'),

    contract_address VARCHAR(42) NOT NULL,

    blockchain_tx_hash VARCHAR(66) UNIQUE,

    blockchain_block_number BIGINT,

    blockchain_event_index BIGINT
        CHECK (blockchain_event_index >= 0),

    blockchain_timestamp TIMESTAMPTZ,

    custody_id INTEGER UNIQUE
        REFERENCES custody_history(custody_id),

    transaction_status VARCHAR(30) NOT NULL
        DEFAULT 'pending'
        CHECK (
            transaction_status IN (
                'pending',
                'submitted',
                'confirmed',
                'completed',
                'recovery_required'
            )
        ),

    last_error TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    completed_at TIMESTAMPTZ,

    CHECK (
        action <> 'transferred'
        OR transferred_to IS NOT NULL
    )

);

CREATE INDEX IF NOT EXISTS
    idx_custody_journal_status
ON custody_transaction_journal(transaction_status);

CREATE INDEX IF NOT EXISTS
    idx_custody_journal_evidence
ON custody_transaction_journal(evidence_id);

CREATE UNIQUE INDEX IF NOT EXISTS
    idx_custody_journal_blockchain_event
ON custody_transaction_journal(
    contract_address,
    evidence_id,
    blockchain_event_index
)
WHERE blockchain_event_index IS NOT NULL;
