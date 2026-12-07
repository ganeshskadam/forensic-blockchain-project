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

async function inspectJournal(journal) {

    const checks = {};

    checks.recovery_status =
        journal.transaction_status === "recovery_required";

    checks.transaction_hash_available =
        /^0x[a-fA-F0-9]{64}$/.test(
            journal.blockchain_tx_hash || ""
        );

    checks.event_index_available =
        journal.blockchain_event_index != null;

    checks.block_number_available =
        journal.blockchain_block_number != null;

    checks.timestamp_available =
        journal.blockchain_timestamp != null;

    checks.no_completed_custody_id =
        journal.custody_id === null;

    const expectedHash = crypto
        .createHash("sha256")
        .update([
            journal.evidence_id,
            journal.action,
            journal.performed_by,
            journal.transferred_to || "",
            journal.notes || ""
        ].join("|"))
        .digest("hex");

    checks.event_hash_matches =
        expectedHash === journal.event_hash;

    const evidence = await pool.query(`
        SELECT evidence_id, case_id
        FROM evidence
        WHERE evidence_id = $1
    `, [journal.evidence_id]);

    checks.evidence_exists =
        evidence.rowCount === 1;

    const user = await pool.query(`
        SELECT user_id
        FROM users
        WHERE user_id = $1
    `, [journal.performed_by]);

    checks.original_user_exists =
        user.rowCount === 1;

    if (journal.transferred_to !== null) {

        const recipient = await pool.query(`
            SELECT user_id
            FROM users
            WHERE user_id = $1
        `, [journal.transferred_to]);

        checks.recipient_exists =
            recipient.rowCount === 1;

    } else {

        checks.recipient_exists = true;

    }

    const existing = await pool.query(`
        SELECT custody_id
        FROM custody_history
        WHERE blockchain_tx_hash = $1
    `, [journal.blockchain_tx_hash]);

    checks.no_duplicate_transaction =
        existing.rowCount === 0;

    const history = await pool.query(`
        SELECT *
        FROM custody_history
        WHERE evidence_id = $1
        ORDER BY performed_at ASC, custody_id ASC
    `, [journal.evidence_id]);

    const index =
        journal.blockchain_event_index == null
            ? null
            : BigInt(journal.blockchain_event_index);

    checks.database_sequence_correct =
        index !== null &&
        BigInt(history.rowCount) === index;

    let confirmation = null;

    try {

        if (
            !checks.transaction_hash_available ||
            index === null
        ) {
            throw new Error(
                "Missing blockchain recovery information"
            );
        }

        confirmation =
            await verifyCustodyTransaction(
                journal,
                journal.blockchain_tx_hash,
                index
            );

        checks.blockchain_transaction_verified =
            confirmation.verified === true;

        checks.block_number_matches =
            Number(journal.blockchain_block_number) ===
            confirmation.blockNumber;

        checks.event_index_matches =
            String(journal.blockchain_event_index) ===
            confirmation.eventIndex;

        checks.timestamp_matches =
            new Date(
                journal.blockchain_timestamp
            ).toISOString() === confirmation.timestamp;

        const chainCount =
            await contract.getCustodyEventCount(
                journal.evidence_id
            );

        checks.blockchain_sequence_correct =
            BigInt(chainCount) === index + 1n;

        // Verify all previous database custody events
        // against their original blockchain positions.
        let prefixVerified = true;

        for (let i = 0; i < history.rows.length; i++) {

            const row = history.rows[i];

            const hash = crypto
                .createHash("sha256")
                .update([
                    row.evidence_id,
                    row.action,
                    row.performed_by,
                    row.transferred_to || "",
                    row.notes || ""
                ].join("|"))
                .digest("hex");

            const previous =
                await verifyCustodyTransaction(
                    {
                        ...row,
                        event_hash: hash,
                        contract_address:
                            journal.contract_address
                    },
                    row.blockchain_tx_hash,
                    BigInt(i)
                );

            if (!previous.verified) {
                prefixVerified = false;
            }

        }

        checks.previous_custody_verified =
            prefixVerified;

    } catch (error) {

        checks.blockchain_verification_complete = false;

        console.error(
            "Blockchain verification error:",
            error.message
        );

    }

    console.log("\n=== RECOVERY REQUEST ===");

    console.table({

        request_id: journal.request_id,

        evidence_id: journal.evidence_id,

        action: journal.action,

        performed_by: journal.performed_by,

        transaction_status:
            journal.transaction_status,

        blockchain_tx_hash:
            journal.blockchain_tx_hash,

        blockchain_block:
            journal.blockchain_block_number,

        blockchain_event_index:
            journal.blockchain_event_index,

        blockchain_timestamp:
            confirmation?.timestamp || null,

        last_error: journal.last_error

    });

    console.log("\n=== RECOVERY SAFETY CHECKS ===");

    console.table(
        Object.entries(checks).map(([test, passed]) => ({
            test,
            result: passed ? "PASS" : "FAIL"
        }))
    );

    const ready =
        Object.values(checks).every(Boolean);

    console.log(

        "Tests passed:",

        Object.values(checks).filter(Boolean).length
        + "/" + Object.keys(checks).length

    );

    console.log(
        "Recovery readiness:",
        ready ? "READY" : "BLOCKED"
    );

    return ready;

}

async function main() {

    try {

        const requestId = process.argv[2];

        const result = await pool.query(`
            SELECT *
            FROM custody_transaction_journal
            WHERE transaction_status <> 'completed'
              AND (
                  $1::uuid IS NULL
                  OR request_id = $1::uuid
              )
            ORDER BY created_at
        `, [requestId || null]);

        console.log(
            "Incomplete custody journals:",
            result.rowCount
        );

        let ready = 0;
        let blocked = 0;

        for (const journal of result.rows) {

            if (await inspectJournal(journal)) {
                ready++;
            } else {
                blocked++;
            }

        }

        console.log("\n=== RECOVERY INSPECTION SUMMARY ===");

        console.table({

            incomplete_journals: result.rowCount,

            ready_for_recovery: ready,

            blocked_from_recovery: blocked,

            mode: "READ ONLY"

        });

        console.log("\nInspection completed.");
        console.log("No database or blockchain records modified.");

        if (blocked > 0) {
            process.exitCode = 1;
        }

    } catch (error) {

        console.error(
            "Inspection failed:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        await pool.end();

        provider.destroy();

    }

}

main();
