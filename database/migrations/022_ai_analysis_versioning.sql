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
