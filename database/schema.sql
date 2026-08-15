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
    file_type VARCHAR(50),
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
