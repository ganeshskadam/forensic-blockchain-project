const pool = require("../src/db");
const crypto = require("crypto");

const {
    contract,
    provider,
    wallet
} = require("../src/blockchain");

const {
    verifyCustodyTransaction
} = require("../src/services/custodyBlockchainVerification");

async function getBlock() {
    return Number(BigInt(
        await provider.send("eth_blockNumber", [])
    ));
}

async function getNonce() {
    return Number(BigInt(
        await provider.send(
            "eth_getTransactionCount",
            [await wallet.getAddress(), "pending"]
        )
    ));
}

function normalize(value) {
    return String(value || "").toLowerCase();
}

function sameTime(a, b) {
    return a != null &&
           b != null &&
           Number.isFinite(new Date(a).getTime()) &&
           new Date(a).getTime() === new Date(b).getTime();
}

function calculateHash(row) {
    return crypto.createHash("sha256")
        .update([
            row.evidence_id,
            row.action,
            row.performed_by,
            row.transferred_to || "",
            row.notes || ""
        ].join("|"))
        .digest("hex");
}

async function audit() {

    let client;

    try {

        client = await pool.connect();

        await client.query(
            "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        );

        const initialBlock = await getBlock();
        const initialNonce = await getNonce();

        const contractAddress =
            await contract.getAddress();

        const journals = await client.query(`
            SELECT *
            FROM custody_transaction_journal
            ORDER BY created_at, request_id
        `);

        const results = [];

        console.log(
            "\n=== CUSTODY TRANSACTION JOURNAL AUDIT ==="
        );

        for (const journal of journals.rows) {

            const checks = {};
            const issues = [];

            function check(name, condition) {

                checks[name] = Boolean(condition);

                if (!condition) {
                    issues.push(name);
                }
            }

            try {

                check(
                    "valid_request_id",
                    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
                        .test(journal.request_id)
                );

                check(
                    "journal_completed",
                    journal.transaction_status === "completed"
                );

                check(
                    "completion_timestamp",
                    journal.completed_at != null
                );

                check(
                    "completion_order",
                    journal.completed_at != null &&
                    new Date(journal.completed_at) >=
                    new Date(journal.created_at)
                );

                check(
                    "custody_id_available",
                    journal.custody_id != null
                );

                check(
                    "valid_event_hash",
                    /^[a-f0-9]{64}$/.test(
                        journal.event_hash || ""
                    )
                );

                check(
                    "journal_hash_match",
                    calculateHash(journal) ===
                    journal.event_hash
                );

                check(
                    "contract_match",
                    normalize(journal.contract_address) ===
                    normalize(contractAddress)
                );

                check(
                    "valid_transaction_hash",
                    /^0x[a-fA-F0-9]{64}$/.test(
                        journal.blockchain_tx_hash || ""
                    )
                );

                check(
                    "block_number_available",
                    journal.blockchain_block_number != null
                );

                check(
                    "event_index_available",
                    journal.blockchain_event_index != null &&
                    BigInt(journal.blockchain_event_index) >= 0n
                );

                check(
                    "blockchain_timestamp_available",
                    journal.blockchain_timestamp != null
                );

                const custodyResult =
                    await client.query(`
                        SELECT *
                        FROM custody_history
                        WHERE custody_id = $1
                    `, [journal.custody_id]);

                check(
                    "custody_record_exists",
                    custodyResult.rowCount === 1
                );

                const custody = custodyResult.rows[0];
                journal.auditDbTx = custody?.blockchain_tx_hash;

                if (!custody) {
                    throw new Error(
                        "Custody database record missing"
                    );
                }

                check(
                    "evidence_id_match",
                    custody.evidence_id ===
                    journal.evidence_id
                );

                check(
                    "action_match",
                    custody.action === journal.action
                );

                check(
                    "performed_by_match",
                    custody.performed_by ===
                    journal.performed_by
                );

                check(
                    "recipient_match",
                    custody.transferred_to ===
                    journal.transferred_to
                );

                check(
                    "notes_match",
                    custody.notes === journal.notes
                );

                check(
                    "custody_transaction_match",
                    normalize(custody.blockchain_tx_hash) ===
                    normalize(journal.blockchain_tx_hash)
                );

                check(
                    "custody_hash_match",
                    calculateHash(custody) ===
                    journal.event_hash
                );

                check(
                    "custody_timestamp_match",
                    sameTime(
                        custody.performed_at,
                        journal.blockchain_timestamp
                    )
                );

                const references =
                    await client.query(`
                        SELECT
                            EXISTS (
                                SELECT 1
                                FROM evidence
                                WHERE evidence_id = $1
                            ) AS evidence_exists,

                            EXISTS (
                                SELECT 1
                                FROM users
                                WHERE user_id = $2
                            ) AS performer_exists,

                            (
                                $3::integer IS NULL OR
                                EXISTS (
                                    SELECT 1
                                    FROM users
                                    WHERE user_id = $3
                                )
                            ) AS recipient_exists
                    `, [
                        journal.evidence_id,
                        journal.performed_by,
                        journal.transferred_to
                    ]);

                check(
                    "evidence_reference",
                    references.rows[0].evidence_exists
                );

                check(
                    "performer_reference",
                    references.rows[0].performer_exists
                );

                check(
                    "recipient_reference",
                    references.rows[0].recipient_exists
                );

                check(
                    "transfer_recipient_valid",
                    journal.action !== "transferred"
                        ? journal.transferred_to == null
                        : journal.transferred_to != null &&
                          journal.transferred_to !==
                          journal.performed_by
                );

                const sequence =
                    await client.query(`
                        SELECT custody_id
                        FROM custody_history
                        WHERE evidence_id = $1
                        ORDER BY performed_at, custody_id
                    `, [journal.evidence_id]);

                const index = sequence.rows.findIndex(
                    row => row.custody_id === journal.custody_id
                );

                check(
                    "database_sequence_match",
                    index >= 0 &&
                    String(index) ===
                    String(journal.blockchain_event_index)
                );

                const chainCount =
                    await contract.getCustodyEventCount(
                        journal.evidence_id,
                        { blockTag: initialBlock }
                    );

                check(
                    "custody_count_match",
                    BigInt(sequence.rowCount) ===
                    BigInt(chainCount)
                );

                const confirmation =
                    await verifyCustodyTransaction(
                        journal,
                        journal.blockchain_tx_hash,
                        journal.blockchain_event_index
                    );

                check(
                    "blockchain_transaction_verified",
                    confirmation.verified === true
                );

                check(
                    "confirmed_transaction_match",
                    normalize(confirmation.txHash) ===
                    normalize(journal.blockchain_tx_hash)
                );

                check(
                    "confirmed_block_match",
                    String(confirmation.blockNumber) ===
                    String(journal.blockchain_block_number)
                );

                check(
                    "confirmed_index_match",
                    String(confirmation.eventIndex) ===
                    String(journal.blockchain_event_index)
                );

                check(
                    "confirmed_timestamp_match",
                    sameTime(
                        confirmation.timestamp,
                        journal.blockchain_timestamp
                    )
                );

                check(
                    "confirmed_hash_match",
                    confirmation.eventHash ===
                    journal.event_hash
                );

            } catch (error) {

                issues.push(error.message);
            }

            let replayVerified = false;
            if (issues.length) {
                try {
                    replayVerified = await require("./verifyJournalReplay")(
                        journal, issues, contract, provider, initialBlock, true
                    );
                } catch {
                    issues.push("replay_proof_unavailable");
                }
            }

            const passed =
                Object.values(checks)
                    .filter(Boolean).length;

            results.push({
                replay: replayVerified ? "REPLAY_VERIFIED" : "UNVERIFIED_OR_NATIVE",

                request_id: journal.request_id,

                evidence_id: journal.evidence_id,

                custody_id: journal.custody_id,

                status: journal.transaction_status,

                checks_passed: passed,

                total_checks: Object.keys(checks).length,

                result:
                    issues.length === 0
                        ? "PASS"
                        : "REVIEW",

                issues

            });
        }

        console.log("\n=== JOURNAL RESULTS ===");

        console.table(
            results.map(({ issues, ...row }) => row)
        );

        const review = results.filter(
            row => row.result !== "PASS"
        );

        console.log("\n=== JOURNAL ISSUES ===");

        if (review.length === 0) {

            console.log("No custody journal integrity issues.");

        } else {

            for (const row of review) {

                console.log(
                    row.request_id + ": " +
                    row.issues.join("; ")
                );
            }
        }

        const finalBlock = await getBlock();
        const finalNonce = await getNonce();

        const totalChecks = results.reduce(
            (sum, row) => sum + row.total_checks,
            0
        );

        const passedChecks = results.reduce(
            (sum, row) => sum + row.checks_passed,
            0
        );

        const systemChecks = {

            all_journals_completed:
                journals.rows.every(
                    row =>
                        row.transaction_status === "completed"
                ),

            unique_request_ids:
                new Set(journals.rows.map(
                    row => row.request_id
                )).size === journals.rowCount,

            unique_transaction_hashes:
                new Set(journals.rows.map(
                    row => normalize(row.blockchain_tx_hash)
                )).size === journals.rowCount,

            unique_custody_ids:
                new Set(journals.rows.map(
                    row => row.custody_id
                )).size === journals.rowCount,

            blockchain_unchanged:
                initialBlock === finalBlock,

            nonce_unchanged:
                initialNonce === finalNonce
        };

        console.log("\n=== SYSTEM CHECKS ===");

        console.table(systemChecks);

        console.log("\n=== CUSTODY JOURNAL SUMMARY ===");

        console.table({

            journal_records: journals.rowCount,

            fully_verified: results.filter(
                row => row.result === "PASS"
            ).length,

            requires_review: review.length,

            total_checks: totalChecks,

            passed_checks: passedChecks,

            failed_checks: totalChecks - passedChecks,

            system_checks_passed:
                Object.values(systemChecks)
                    .filter(Boolean).length,

            system_checks_total:
                Object.keys(systemChecks).length,

            initial_block: initialBlock,

            final_block: finalBlock,

            initial_nonce: initialNonce,

            final_nonce: finalNonce,

            mode: "READ ONLY"

        });

        await client.query("COMMIT");

        if (
            journals.rowCount === 0 ||
            review.some(row => row.replay !== "REPLAY_VERIFIED") ||
            Object.values(systemChecks).some(
                value => !value
            )
        ) {
            process.exitCode = 1;
        } else if (review.length) {
            console.log("REVIEW_REQUIRED: replica events verified, historical findings retained.");
            process.exitCode = 2;
        }

        console.log("\nAudit completed.");
        console.log("No records modified.");

    } catch (error) {

        if (client) {
            await client.query("ROLLBACK")
                .catch(() => {});
        }

        console.error(
            "Audit failed:",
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

audit();
