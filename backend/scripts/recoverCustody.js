const pool = require("../src/db");
const crypto = require("crypto");

const {
    contract,
    provider
} = require("../src/blockchain");

const {
    verifyCustodyTransaction
} = require(
    "../src/services/custodyBlockchainVerification"
);

function requireCheck(condition, message) {

    if (!condition) {
        throw new Error(message);
    }

}

function calculateHash(row) {

    return crypto
        .createHash("sha256")
        .update([
            row.evidence_id,
            row.action,
            row.performed_by,
            row.transferred_to || "",
            row.notes || ""
        ].join("|"))
        .digest("hex");

}

async function recover() {

    let client = null;
    let transactionOpen = false;

    try {

        const requestId = process.argv[2];

        const options = process.argv.slice(3);

        requireCheck(
            options.length === 0 ||
            (
                options.length === 1 &&
                options[0] === "--apply"
            ),
            "Invalid options"
        );

        const apply = options.includes("--apply");

        requireCheck(
            typeof requestId === "string" &&
            /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId),
            "Valid request UUID required"
        );

        console.log(
            "Recovery mode:",
            apply ? "APPLY" : "DRY RUN"
        );

        client = await pool.connect();

        await client.query("BEGIN");

        transactionOpen = true;

        if (apply) {

            // Prevent concurrent writes during recovery.
            await client.query(
                "SET LOCAL lock_timeout = '5s'"
            );

            await client.query(`
                LOCK TABLE custody_transaction_journal,
                           custody_history
                IN SHARE ROW EXCLUSIVE MODE
            `);

        } else {

            await client.query(
                "SET TRANSACTION READ ONLY"
            );

        }

        const result = await client.query(`
            SELECT *
            FROM custody_transaction_journal
            WHERE request_id = $1
            ${apply ? "FOR UPDATE" : ""}
        `, [requestId]);

        requireCheck(
            result.rowCount === 1,
            "Custody recovery journal not found"
        );

        const journal = result.rows[0];

        requireCheck(
            calculateHash(journal) === journal.event_hash,
            "Journal event hash mismatch"
        );

        requireCheck(
            /^0x[a-fA-F0-9]{64}$/.test(
                journal.blockchain_tx_hash || ""
            ),
            "Original transaction hash unavailable"
        );

        requireCheck(
            journal.blockchain_event_index != null &&
            journal.blockchain_block_number != null &&
            journal.blockchain_timestamp != null,
            "Incomplete blockchain confirmation"
        );

        const index = BigInt(
            journal.blockchain_event_index
        );

        const confirmation =
            await verifyCustodyTransaction(
                journal,
                journal.blockchain_tx_hash,
                index
            );

        requireCheck(
            confirmation.verified === true,
            "Blockchain transaction verification failed"
        );

        requireCheck(
            Number(journal.blockchain_block_number) ===
                confirmation.blockNumber,
            "Blockchain block mismatch"
        );

        requireCheck(
            String(journal.blockchain_event_index) ===
                confirmation.eventIndex,
            "Blockchain event index mismatch"
        );

        requireCheck(
            new Date(
                journal.blockchain_timestamp
            ).toISOString() === confirmation.timestamp,
            "Blockchain timestamp mismatch"
        );

        // Check repeated recovery safely.
        if (journal.transaction_status === "completed") {

            const existing = await client.query(`
                SELECT *
                FROM custody_history
                WHERE custody_id = $1
                  AND blockchain_tx_hash = $2
            `, [
                journal.custody_id,
                journal.blockchain_tx_hash
            ]);

            requireCheck(
                existing.rowCount === 1,
                "Completed custody record missing"
            );

            const row = existing.rows[0];

            requireCheck(
                calculateHash(row) === journal.event_hash &&
                row.evidence_id === journal.evidence_id &&
                row.action === journal.action &&
                Number(row.performed_by) ===
                    Number(journal.performed_by) &&
                row.transferred_to === journal.transferred_to &&
                row.notes === journal.notes,
                "Completed custody record mismatch"
            );

            requireCheck(
                new Date(row.performed_at).toISOString() ===
                    confirmation.timestamp,
                "Completed custody timestamp mismatch"
            );

            await client.query("ROLLBACK");

            transactionOpen = false;

            console.log("ALREADY RECOVERED");

            console.table({
                request_id: journal.request_id,
                custody_id: journal.custody_id,
                blockchain_tx_hash:
                    journal.blockchain_tx_hash
            });

            return;

        }

        requireCheck(
            journal.transaction_status ===
                "recovery_required",
            "Journal is not in recovery_required status"
        );

        requireCheck(
            journal.custody_id === null,
            "Unexpected existing custody ID"
        );

        const evidence = await client.query(`
            SELECT evidence_id
            FROM evidence
            WHERE evidence_id = $1
        `, [journal.evidence_id]);

        requireCheck(
            evidence.rowCount === 1,
            "Original evidence missing"
        );

        const user = await client.query(`
            SELECT user_id
            FROM users
            WHERE user_id = $1
        `, [journal.performed_by]);

        requireCheck(
            user.rowCount === 1,
            "Original user missing"
        );

        if (journal.transferred_to !== null) {

            const recipient = await client.query(`
                SELECT user_id
                FROM users
                WHERE user_id = $1
            `, [journal.transferred_to]);

            requireCheck(
                recipient.rowCount === 1,
                "Original recipient missing"
            );

        }

        const duplicate = await client.query(`
            SELECT custody_id
            FROM custody_history
            WHERE blockchain_tx_hash = $1
        `, [journal.blockchain_tx_hash]);

        requireCheck(
            duplicate.rowCount === 0,
            "Transaction already exists in custody history"
        );

        const history = await client.query(`
            SELECT *
            FROM custody_history
            WHERE evidence_id = $1
            ORDER BY performed_at ASC, custody_id ASC
        `, [journal.evidence_id]);

        requireCheck(
            BigInt(history.rowCount) === index,
            "Database custody sequence mismatch"
        );

        const chainCount =
            await contract.getCustodyEventCount(
                journal.evidence_id
            );

        requireCheck(
            BigInt(chainCount) === index + 1n,
            "Blockchain custody sequence mismatch"
        );

        // Verify every previous custody event.
        for (let i = 0; i < history.rows.length; i++) {

            const row = history.rows[i];

            const previous =
                await verifyCustodyTransaction(
                    {
                        ...row,
                        event_hash: calculateHash(row),
                        contract_address:
                            journal.contract_address
                    },
                    row.blockchain_tx_hash,
                    BigInt(i)
                );

            requireCheck(
                previous.verified === true,
                "Previous custody verification failed"
            );

            requireCheck(
                new Date(row.performed_at).getTime() <=
                    new Date(confirmation.timestamp).getTime(),
                "Recovered timestamp would break custody ordering"
            );

        }

        console.log("\n=== VERIFIED RECOVERY PLAN ===");

        console.table({

            request_id: journal.request_id,

            evidence_id: journal.evidence_id,

            action: journal.action,

            performed_by: journal.performed_by,

            transferred_to: journal.transferred_to,

            notes: journal.notes,

            original_transaction:
                confirmation.txHash,

            original_block:
                confirmation.blockNumber,

            event_index:
                confirmation.eventIndex,

            original_timestamp:
                confirmation.timestamp,

            previous_custody_count:
                history.rowCount,

            blockchain_verified: true

        });

        if (!apply) {

            await client.query("ROLLBACK");

            transactionOpen = false;

            console.log(
                "DRY RUN SUCCESS: READY FOR RECOVERY"
            );

            console.log(
                "No database or blockchain changes made."
            );

            return;

        }

        // Recover the original confirmed event.
        const inserted = await client.query(`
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
            journal.evidence_id,
            journal.action,
            journal.performed_by,
            journal.transferred_to,
            journal.notes,
            confirmation.txHash,
            confirmation.timestamp
        ]);

        requireCheck(
            inserted.rowCount === 1,
            "Custody recovery insert failed"
        );

        const custody = inserted.rows[0];

        const updated = await client.query(`
            UPDATE custody_transaction_journal
            SET transaction_status = 'completed',
                custody_id = $2,
                completed_at = NOW(),
                updated_at = NOW(),
                last_error = NULL
            WHERE request_id = $1
              AND transaction_status = 'recovery_required'
              AND custody_id IS NULL
            RETURNING *
        `, [
            requestId,
            custody.custody_id
        ]);

        requireCheck(
            updated.rowCount === 1,
            "Recovery journal completion failed"
        );

        await client.query("COMMIT");

        transactionOpen = false;

        console.log("\n=== RECOVERY SUCCESS ===");

        console.table({

            request_id: requestId,

            evidence_id: custody.evidence_id,

            custody_id: custody.custody_id,

            transaction_status: "completed",

            original_transaction:
                confirmation.txHash,

            original_block:
                confirmation.blockNumber,

            original_timestamp:
                confirmation.timestamp,

            new_blockchain_transaction: false

        });

    } catch (error) {

        if (client && transactionOpen) {

            await client.query("ROLLBACK")
                .catch(() => {});

        }

        console.error(
            "Recovery stopped:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        if (client) {
            client.release();
        }

        await pool.end();

        provider.destroy();

    }

}

recover();
