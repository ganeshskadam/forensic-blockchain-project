const pool = require("../db");

// Create a journal before submitting a blockchain transaction.
async function createPendingCustody(data) {

    const result = await pool.query(`
        INSERT INTO custody_transaction_journal (
            request_id,
            evidence_id,
            action,
            performed_by,
            transferred_to,
            notes,
            event_hash,
            contract_address
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (request_id) DO NOTHING
        RETURNING *
    `, [
        data.request_id,
        data.evidence_id,
        data.action,
        data.performed_by,
        data.transferred_to ?? null,
        data.notes ?? null,
        data.event_hash,
        data.contract_address
    ]);

    if (result.rowCount === 1) {
        return {
            created: true,
            journal: result.rows[0]
        };
    }

    const existing = await pool.query(`
        SELECT *
        FROM custody_transaction_journal
        WHERE request_id = $1
    `, [data.request_id]);

    if (existing.rowCount !== 1) {
        throw new Error("Custody journal lookup failed");
    }

    const row = existing.rows[0];

    const sameRequest =
        row.evidence_id === data.evidence_id &&
        row.action === data.action &&
        Number(row.performed_by) ===
            Number(data.performed_by) &&
        row.transferred_to ===
            (data.transferred_to ?? null) &&
        row.notes === (data.notes ?? null) &&
        row.event_hash === data.event_hash &&
        row.contract_address.toLowerCase() ===
            data.contract_address.toLowerCase();

    if (!sameRequest) {

        const error = new Error(
            "Request ID already belongs to a different custody operation"
        );

        error.statusCode = 409;

        throw error;
    }

    return {
        created: false,
        journal: row
    };

}


// Save submitted transaction hash.
async function markSubmitted(requestId, txHash) {

    const result = await pool.query(`
        UPDATE custody_transaction_journal
        SET transaction_status = 'submitted',
            blockchain_tx_hash = $2,
            updated_at = NOW()
        WHERE request_id = $1
          AND transaction_status = 'pending'
        RETURNING *
    `, [requestId, txHash]);

    if (result.rowCount !== 1) {
        throw new Error(
            "Custody journal submission update failed"
        );
    }

    return result.rows[0];

}


// Save verified blockchain confirmation.
async function markConfirmed(requestId, confirmation) {

    const result = await pool.query(`
        UPDATE custody_transaction_journal
        SET transaction_status = 'confirmed',
            blockchain_tx_hash = $2,
            blockchain_block_number = $3,
            blockchain_event_index = $4,
            blockchain_timestamp = $5,
            updated_at = NOW()
        WHERE request_id = $1
          AND transaction_status IN ('pending', 'submitted')
          AND (
              blockchain_tx_hash IS NULL
              OR blockchain_tx_hash = $2
          )
        RETURNING *
    `, [
        requestId,
        confirmation.txHash,
        confirmation.blockNumber,
        confirmation.eventIndex,
        confirmation.timestamp
    ]);

    if (result.rowCount !== 1) {
        throw new Error(
            "Custody journal confirmation update failed"
        );
    }

    return result.rows[0];

}


// Preserve failed operations for recovery.
async function markRecoveryRequired(requestId, error) {

    const txHash = error.blockchainTxHash || null;

    const blockNumber =
        error.blockchainReceipt?.blockNumber ?? null;

    await pool.query(`
        UPDATE custody_transaction_journal
        SET transaction_status = 'recovery_required',
            blockchain_tx_hash =
                COALESCE(blockchain_tx_hash, $2),
            blockchain_block_number =
                COALESCE(blockchain_block_number, $3),
            last_error = $4,
            updated_at = NOW()
        WHERE request_id = $1
          AND transaction_status <> 'completed'
    `, [
        requestId,
        txHash,
        blockNumber,
        String(error.message || error).slice(0, 2000)
    ]);

}


// Atomically save custody history and complete journal.
async function finalizeCustody(requestId) {

    const client = await pool.connect();

    try {

        await client.query("BEGIN");

        const journal = await client.query(`
            SELECT *
            FROM custody_transaction_journal
            WHERE request_id = $1
            FOR UPDATE
        `, [requestId]);

        if (journal.rowCount !== 1) {
            throw new Error("Custody journal not found");
        }

        const data = journal.rows[0];

        // Safe repeated finalization.
        if (data.transaction_status === "completed") {

            const existing = await client.query(`
                SELECT *
                FROM custody_history
                WHERE custody_id = $1
                  AND blockchain_tx_hash = $2
            `, [
                data.custody_id,
                data.blockchain_tx_hash
            ]);

            if (existing.rowCount !== 1) {
                throw new Error(
                    "Completed custody record is missing"
                );
            }

            await client.query("COMMIT");

            return existing.rows[0];

        }

        if (
            data.transaction_status !== "confirmed" ||
            !data.blockchain_tx_hash ||
            data.blockchain_event_index == null ||
            data.blockchain_block_number == null ||
            !data.blockchain_timestamp
        ) {
            throw new Error(
                "Verified blockchain confirmation required"
            );
        }

        // Preserve blockchain custody ordering.
        const previous = await client.query(`
            SELECT COUNT(*) AS count
            FROM custody_history
            WHERE evidence_id = $1
        `, [data.evidence_id]);

        if (
            BigInt(previous.rows[0].count) !==
            BigInt(data.blockchain_event_index)
        ) {
            throw new Error(
                "Custody sequence mismatch; recovery required"
            );
        }

        const result = await client.query(`
            INSERT INTO custody_history (
                evidence_id,
                action,
                performed_by,
                transferred_to,
                notes,
                blockchain_tx_hash,
                performed_at
            )
            VALUES (
                $1,$2,$3,$4,$5,$6,
                $7::timestamptz AT TIME ZONE 'Asia/Kolkata'
            )
            RETURNING *
        `, [
            data.evidence_id,
            data.action,
            data.performed_by,
            data.transferred_to,
            data.notes,
            data.blockchain_tx_hash,
            data.blockchain_timestamp
        ]);

        const updated = await client.query(`
            UPDATE custody_transaction_journal
            SET transaction_status = 'completed',
                custody_id = $2,
                completed_at = NOW(),
                updated_at = NOW(),
                last_error = NULL
            WHERE request_id = $1
              AND transaction_status = 'confirmed'
        `, [
            requestId,
            result.rows[0].custody_id
        ]);

        if (updated.rowCount !== 1) {
            throw new Error(
                "Custody journal completion failed"
            );
        }

        await client.query("COMMIT");

        return result.rows[0];

    } catch (error) {

        await client.query("ROLLBACK").catch(() => {});

        throw error;

    } finally {

        client.release();

    }

}


async function getJournal(requestId) {

    const result = await pool.query(`
        SELECT *
        FROM custody_transaction_journal
        WHERE request_id = $1
    `, [requestId]);

    return result.rows[0] || null;

}


module.exports = {
    createPendingCustody,
    markSubmitted,
    markConfirmed,
    markRecoveryRequired,
    finalizeCustody,
    getJournal
};
