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

        const evidence = await client.query(`
            SELECT evidence_id
            FROM evidence
            ORDER BY evidence_id
        `);

        const custody = await client.query(`
            SELECT *,
                ROW_NUMBER() OVER (
                    PARTITION BY evidence_id
                    ORDER BY performed_at, custody_id
                ) - 1 AS event_index
            FROM custody_history
            ORDER BY evidence_id, performed_at, custody_id
        `);

        const results = [];
        const countIssues = [];

        let blockchainCustodyCount = 0n;

        console.log("\n=== COMPLETE CUSTODY AUDIT ===");

        const dbCounts = new Map();

        for (const row of custody.rows) {
            dbCounts.set(
                row.evidence_id,
                (dbCounts.get(row.evidence_id) || 0n) + 1n
            );
        }

        // Verify custody count for every evidence ID.
        for (const row of evidence.rows) {

            const chainCount =
                await contract.getCustodyEventCount(
                    row.evidence_id,
                    { blockTag: initialBlock }
                );

            blockchainCustodyCount += chainCount;

            const dbCount =
                dbCounts.get(row.evidence_id) || 0n;

            if (dbCount !== chainCount) {

                countIssues.push({
                    evidence_id: row.evidence_id,
                    database: dbCount.toString(),
                    blockchain: chainCount.toString()
                });

            }
        }

        // Verify every custody transaction.
        for (const row of custody.rows) {

            const eventHash = calculateHash(row);

            const result = {
                custody_id: row.custody_id,
                evidence_id: row.evidence_id,
                action: row.action,
                event_index: row.event_index,
                hash: "NOT CHECKED",
                action_match: "NOT CHECKED",
                transaction: "NOT CHECKED",
                receipt: "NOT CHECKED",
                sequence: "NOT CHECKED",
                timestamp: "NOT CHECKED",
                result: "REVIEW",
                issue: ""
            };

            try {

                const storedEvent =
                    await contract.getCustodyEvent(
                        row.evidence_id,
                        BigInt(row.event_index),
                        { blockTag: initialBlock }
                    );

                result.hash =
                    storedEvent.eventHash.toLowerCase() ===
                    "0x" + eventHash
                        ? "PASS"
                        : "FAIL";

                result.action_match =
                    storedEvent.action === row.action
                        ? "PASS"
                        : "FAIL";

                const verification =
                    await verifyCustodyTransaction(
                        {
                            evidence_id: row.evidence_id,
                            action: row.action,
                            event_hash: eventHash,
                            contract_address: contractAddress,
                            blockchain_tx_hash:
                                row.blockchain_tx_hash
                        },
                        row.blockchain_tx_hash,
                        row.event_index
                    );

                if (verification.verified) {

                    result.transaction = "PASS";
                    result.receipt = "PASS";
                    result.sequence = "PASS";

                    // Compare database time with chain time.
                    const dbTime =
                        new Date(row.performed_at).getTime();

                    const chainTime =
                        new Date(
                            verification.timestamp
                        ).getTime();

                    result.timestamp =
                        dbTime === chainTime
                            ? "MATCH"
                            : "DIFFERENT";

                    if (
                        result.hash === "PASS" &&
                        result.action_match === "PASS"
                    ) {

                        result.result =
                            result.timestamp === "MATCH"
                                ? "FULLY_VERIFIED"
                                : "TIMESTAMP_REVIEW";

                    }
                }

            } catch (error) {

                result.issue = error.message;

            }

            results.push(result);
        }

        console.log("\n=== ALL CUSTODY RESULTS ===");

        console.table(results);

        console.log("\n=== COUNT MISMATCHES ===");

        if (countIssues.length === 0) {
            console.log("No custody count mismatches.");
        } else {
            console.table(countIssues);
        }

        const classifications = {};

        for (const row of results) {

            classifications[row.result] =
                (classifications[row.result] || 0) + 1;

        }

        console.log("\n=== CLASSIFICATION SUMMARY ===");

        console.table(classifications);

        const finalBlock = await getBlock();
        const finalNonce = await getNonce();

        const passed = key =>
            results.filter(r => r[key] === "PASS").length;

        const summary = {

            evidence_inspected: evidence.rowCount,

            database_custody: custody.rowCount,

            blockchain_custody:
                blockchainCustodyCount.toString(),

            event_hashes_verified: passed("hash"),

            actions_verified: passed("action_match"),

            transactions_verified: passed("transaction"),

            receipts_verified: passed("receipt"),

            sequences_verified: passed("sequence"),

            timestamps_matched:
                results.filter(
                    r => r.timestamp === "MATCH"
                ).length,

            timestamps_different:
                results.filter(
                    r => r.timestamp === "DIFFERENT"
                ).length,

            fully_verified:
                classifications.FULLY_VERIFIED || 0,

            timestamp_review:
                classifications.TIMESTAMP_REVIEW || 0,

            other_review:
                classifications.REVIEW || 0,

            custody_count_mismatches:
                countIssues.length,

            initial_block: initialBlock,

            final_block: finalBlock,

            initial_nonce: initialNonce,

            final_nonce: finalNonce,

            blockchain_unchanged:
                initialBlock === finalBlock,

            nonce_unchanged:
                initialNonce === finalNonce,

            mode: "READ ONLY"

        };

        console.log("\n=== CUSTODY AUDIT SUMMARY ===");

        console.table(summary);

        await client.query("COMMIT");

        if (
            countIssues.length > 0 ||
            BigInt(custody.rowCount) !== blockchainCustodyCount ||
            initialBlock !== finalBlock ||
            initialNonce !== finalNonce ||
            results.some(
                r => r.result !== "FULLY_VERIFIED"
            )
        ) {
            process.exitCode = 1;
        }

        console.log("\nAudit completed.");
        console.log("No records modified.");

    } catch (error) {

        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Audit failed:", error.message);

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
