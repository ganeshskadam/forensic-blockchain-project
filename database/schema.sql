-- Users table
CREATE TABLE users (
    user_id SERIAL PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(30) NOT NULL CHECK (
        role IN ('investigator', 'forensic_analyst', 'legal_staff', 'admin')
    ),
    wallet_address VARCHAR(42),
    created_at TIMESTAMP DEFAULT NOW()
);

-- Cases table
CREATE TABLE cases (
    case_id SERIAL PRIMARY KEY,
    case_number VARCHAR(50) UNIQUE NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    status VARCHAR(30) DEFAULT 'open' CHECK (
        status IN ('open', 'closed', 'archived')
    ),
    created_by INTEGER REFERENCES users(user_id),
    created_at TIMESTAMP DEFAULT NOW()
);

-- Evidence metadata table
CREATE TABLE evidence (
    evidence_id VARCHAR(50) PRIMARY KEY,
    case_id INTEGER REFERENCES cases(case_id),
    file_name VARCHAR(255) NOT NULL,
    file_type TEXT,
    file_size_bytes BIGINT,
    sha256_hash VARCHAR(64) NOT NULL,
    storage_path TEXT,
    uploaded_by INTEGER REFERENCES users(user_id),
    blockchain_tx_hash VARCHAR(66),
    contract_address VARCHAR(42),
    uploaded_at TIMESTAMP DEFAULT NOW()
);

-- AI analysis results table
CREATE TABLE ai_analysis (
    analysis_id SERIAL PRIMARY KEY,
    evidence_id VARCHAR(50) REFERENCES evidence(evidence_id),
    ai_result VARCHAR(50) NOT NULL,
    confidence_score NUMERIC(5,2) NOT NULL,
    model_used VARCHAR(100),
    analysis_details JSONB,
    analyzed_at TIMESTAMP DEFAULT NOW()
);

-- Custody history table
CREATE TABLE custody_history (
    custody_id SERIAL PRIMARY KEY,
    evidence_id VARCHAR(50) REFERENCES evidence(evidence_id),
    action VARCHAR(50) NOT NULL CHECK (
        action IN (
            'collected',
            'registered',
            'transferred',
            'received',
            'examined',
            'archived'
        )
    ),
    performed_by INTEGER REFERENCES users(user_id),
    transferred_to INTEGER REFERENCES users(user_id),
    notes TEXT,
    blockchain_tx_hash VARCHAR(66),
    performed_at TIMESTAMP DEFAULT NOW()
);

-- Access/audit log table
CREATE TABLE access_logs (
    log_id SERIAL PRIMARY KEY,
    evidence_id VARCHAR(50) REFERENCES evidence(evidence_id),
    accessed_by INTEGER REFERENCES users(user_id),
    action VARCHAR(50) NOT NULL,
    ip_address VARCHAR(45),
    accessed_at TIMESTAMP DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_evidence_case
ON evidence(case_id);

CREATE INDEX idx_ai_analysis_evidence
ON ai_analysis(evidence_id);

CREATE INDEX idx_custody_evidence
ON custody_history(evidence_id);

CREATE INDEX idx_access_evidence
ON access_logs(evidence_id);


-- Durable evidence registration journal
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

-- Custody transaction recovery journal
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



-- Migration 022: AI Analysis Versioning
BEGIN;

ALTER TABLE ai_analysis
    ADD COLUMN IF NOT EXISTS engine_version VARCHAR(50),
    ADD COLUMN IF NOT EXISTS analysis_schema_version INTEGER,
    ADD COLUMN IF NOT EXISTS analyzed_sha256 VARCHAR(64),
    ADD COLUMN IF NOT EXISTS analysis_trigger VARCHAR(30),
    ADD COLUMN IF NOT EXISTS requested_by INTEGER
        REFERENCES users(user_id),
    ADD COLUMN IF NOT EXISTS recorded_at TIMESTAMPTZ;

ALTER TABLE ai_analysis
    ADD CONSTRAINT ai_analysis_valid_sha256
    CHECK (
        analyzed_sha256 IS NULL
        OR analyzed_sha256 ~ '^[a-f0-9]{64}$'
    );

ALTER TABLE ai_analysis
    ADD CONSTRAINT ai_analysis_valid_schema_version
    CHECK (
        analysis_schema_version IS NULL
        OR analysis_schema_version > 0
    );

ALTER TABLE ai_analysis
    ADD CONSTRAINT ai_analysis_valid_trigger
    CHECK (
        analysis_trigger IS NULL
        OR analysis_trigger IN (
            'upload',
            'manual_reanalysis',
            'recovery',
            'maintenance'
        )
    );

ALTER TABLE ai_analysis
    ADD CONSTRAINT ai_analysis_versioned_record_complete
    CHECK (
        (
            engine_version IS NULL
            AND analysis_schema_version IS NULL
            AND analyzed_sha256 IS NULL
            AND analysis_trigger IS NULL
            AND requested_by IS NULL
            AND recorded_at IS NULL
        )
        OR
        (
            engine_version IS NOT NULL
            AND analysis_schema_version IS NOT NULL
            AND analyzed_sha256 IS NOT NULL
            AND analysis_trigger IS NOT NULL
            AND recorded_at IS NOT NULL
            AND evidence_id IS NOT NULL
            AND (
                analysis_trigger <> 'manual_reanalysis'
                OR requested_by IS NOT NULL
            )
        )
    );

CREATE INDEX IF NOT EXISTS idx_ai_analysis_history
    ON ai_analysis (
        evidence_id,
        analyzed_at DESC NULLS LAST,
        analysis_id DESC
    );

CREATE INDEX IF NOT EXISTS idx_ai_analysis_engine_version
    ON ai_analysis(engine_version);

COMMIT;
