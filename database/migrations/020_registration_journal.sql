CREATE TABLE IF NOT EXISTS evidence_registration_journal (

    evidence_id VARCHAR(50) PRIMARY KEY,

    case_id INTEGER NOT NULL
        REFERENCES cases(case_id),

    uploaded_by INTEGER NOT NULL
        REFERENCES users(user_id),

    file_name VARCHAR(255) NOT NULL,

    file_type TEXT,

    file_size_bytes BIGINT NOT NULL
        CHECK (file_size_bytes >= 0),

    sha256_hash VARCHAR(64) NOT NULL,

    storage_path TEXT NOT NULL,

    contract_address VARCHAR(42) NOT NULL,

    blockchain_tx_hash VARCHAR(66),

    blockchain_block_number BIGINT,

    registration_status VARCHAR(30) NOT NULL
        DEFAULT 'pending'
        CHECK (
            registration_status IN (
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

    completed_at TIMESTAMPTZ

);

CREATE INDEX IF NOT EXISTS
    idx_registration_journal_status
ON evidence_registration_journal(registration_status);
