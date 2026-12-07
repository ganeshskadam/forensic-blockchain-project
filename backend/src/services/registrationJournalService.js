const pool = require("../db");

async function createPendingRegistration(data) {

    const result = await pool.query(`
        INSERT INTO evidence_registration_journal (
            evidence_id,
            case_id,
            uploaded_by,
            file_name,
            file_type,
            file_size_bytes,
            sha256_hash,
            storage_path,
            contract_address
        )
        SELECT
            $1::varchar(50),
            $2::integer,
            $3::integer,
            $4::varchar(255),
            $5::text,
            $6::bigint,
            $7::varchar(64),
            $8::text,
            $9::varchar(42)
        WHERE NOT EXISTS (
            SELECT 1 FROM evidence
            WHERE evidence_id = $1::varchar(50)
        )
        ON CONFLICT (evidence_id) DO NOTHING
        RETURNING *
    `, [
        data.evidence_id,
        data.case_id,
        data.uploaded_by,
        data.file_name,
        data.file_type,
        data.file_size_bytes,
        data.sha256_hash,
        data.storage_path,
        data.contract_address
    ]);

    if (result.rowCount !== 1) {

        const error = new Error(
            "Evidence ID already exists or has a pending registration"
        );

        error.statusCode = 409;

        throw error;

    }

    return result.rows[0];

}

async function markSubmitted(evidenceId, txHash) {

    const result = await pool.query(`
        UPDATE evidence_registration_journal
        SET registration_status = 'submitted',
            blockchain_tx_hash = $2,
            updated_at = NOW()
        WHERE evidence_id = $1
          AND registration_status = 'pending'
    `, [evidenceId, txHash]);

    if (result.rowCount !== 1) {
        throw new Error("Journal submission update failed");
    }

}

async function markConfirmed(evidenceId, txHash, blockNumber) {

    const result = await pool.query(`
        UPDATE evidence_registration_journal
        SET registration_status = 'confirmed',
            blockchain_tx_hash = $2,
            blockchain_block_number = $3,
            updated_at = NOW()
        WHERE evidence_id = $1
          AND registration_status IN ('pending', 'submitted')
    `, [evidenceId, txHash, blockNumber]);

    if (result.rowCount !== 1) {
        throw new Error("Journal confirmation update failed");
    }

}

async function markRecoveryRequired(evidenceId, error) {

    await pool.query(`
        UPDATE evidence_registration_journal
        SET registration_status = 'recovery_required',
            last_error = $2,
            updated_at = NOW()
        WHERE evidence_id = $1
          AND registration_status <> 'completed'
    `, [
        evidenceId,
        String(error.message || error).slice(0, 2000)
    ]);

}

async function finalizeRegistration(evidenceId) {

    const client = await pool.connect();

    try {

        await client.query("BEGIN");

        const journal = await client.query(`
            SELECT *
            FROM evidence_registration_journal
            WHERE evidence_id = $1
            FOR UPDATE
        `, [evidenceId]);

        if (
            journal.rowCount !== 1 ||
            journal.rows[0].registration_status !== "confirmed"
        ) {
            throw new Error(
                "Confirmed registration journal not found"
            );
        }

        const data = journal.rows[0];

        const result = await client.query(`
            INSERT INTO evidence (
                evidence_id,
                case_id,
                file_name,
                file_type,
                file_size_bytes,
                sha256_hash,
                storage_path,
                uploaded_by,
                blockchain_tx_hash,
                contract_address
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            RETURNING *
        `, [
            data.evidence_id,
            data.case_id,
            data.file_name,
            data.file_type,
            data.file_size_bytes,
            data.sha256_hash,
            data.storage_path,
            data.uploaded_by,
            data.blockchain_tx_hash,
            data.contract_address
        ]);

        await client.query(`
            UPDATE evidence_registration_journal
            SET registration_status = 'completed',
                completed_at = NOW(),
                updated_at = NOW(),
                last_error = NULL
            WHERE evidence_id = $1
        `, [evidenceId]);

        await client.query("COMMIT");

        return result.rows[0];

    } catch (error) {

        await client.query("ROLLBACK").catch(() => {});

        throw error;

    } finally {

        client.release();

    }

}

module.exports = {
    createPendingRegistration,
    markSubmitted,
    markConfirmed,
    markRecoveryRequired,
    finalizeRegistration
};
