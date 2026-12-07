const pool = require("../src/db");

const {
    provider,
    contract,
    wallet
} = require("../src/blockchain");

async function inspect() {

    try {

        const initialBlock =
            await provider.getBlockNumber();

        const contractAddress =
            await contract.getAddress();

        const records = await pool.query(`
            SELECT
                evidence_id,
                sha256_hash,
                blockchain_tx_hash,
                contract_address
            FROM evidence
            ORDER BY evidence_id
        `);

        const events = await contract.queryFilter(
            contract.filters.EvidenceRegistered(),
            0,
            initialBlock
        );

        const eventMap = new Map();

        for (const event of events) {

            const evidenceId =
                String(event.args[0]);

            if (!eventMap.has(evidenceId)) {
                eventMap.set(evidenceId, []);
            }

            eventMap.get(evidenceId).push(event);

        }

        console.log("\n=== CURRENT BLOCKCHAIN ===");

        console.table({

            contract_address: contractAddress,

            current_block: initialBlock,

            database_evidence: records.rowCount,

            registration_events: events.length,

            unique_evidence_ids: eventMap.size

        });

        const results = [];

        for (const row of records.rows) {

            const matches =
                eventMap.get(row.evidence_id) || [];

            const event =
                matches.length === 1
                    ? matches[0]
                    : null;

            let originalReceipt = null;

            const originalHash =
                row.blockchain_tx_hash || "";

            if (/^0x[a-fA-F0-9]{64}$/.test(
                originalHash
            )) {

                originalReceipt =
                    await provider.getTransactionReceipt(
                        originalHash
                    );

            }

            let currentReceipt = null;

            if (event) {

                currentReceipt =
                    await provider.getTransactionReceipt(
                        event.transactionHash
                    );

            }

            const hashMatches =
                event !== null &&
                String(event.args[1]) ===
                    row.sha256_hash;

            const sameTransaction =
                event !== null &&
                originalHash.toLowerCase() ===
                    event.transactionHash.toLowerCase();

            const currentReceiptValid =
                currentReceipt !== null &&
                currentReceipt.status === 1 &&
                currentReceipt.to?.toLowerCase() ===
                    contractAddress.toLowerCase();

            let status;

            if (matches.length !== 1) {

                status = "EVENT_COUNT_REVIEW";

            } else if (!hashMatches) {

                status = "EVENT_HASH_MISMATCH";

            } else if (!currentReceiptValid) {

                status = "CURRENT_RECEIPT_INVALID";

            } else if (sameTransaction) {

                status = "STORED_TRANSACTION_MATCH";

            } else if (!originalReceipt) {

                status = "HISTORICAL_RECEIPT_UNAVAILABLE";

            } else {

                status = "TRANSACTION_REFERENCE_REVIEW";

            }

            results.push({

                evidence_id: row.evidence_id,

                original_receipt:
                    originalReceipt
                        ? "AVAILABLE"
                        : "UNAVAILABLE",

                current_event_count: matches.length,

                current_event_hash:
                    hashMatches ? "MATCH" : "REVIEW",

                current_receipt:
                    currentReceiptValid
                        ? "PASS"
                        : "FAIL",

                same_transaction:
                    sameTransaction,

                current_block:
                    event?.blockNumber ?? null,

                status

            });

        }

        console.log(
            "\n=== HISTORICAL TRANSACTION RESULTS ==="
        );

        console.table(results);

        const counts = {};

        for (const row of results) {

            counts[row.status] =
                (counts[row.status] || 0) + 1;

        }

        console.log("\n=== DIAGNOSTIC SUMMARY ===");

        console.table(counts);

        const finalBlock =
            await provider.getBlockNumber();

        const nonce = Number(BigInt(
            await provider.send(
                "eth_getTransactionCount",
                [
                    await wallet.getAddress(),
                    "pending"
                ]
            )
        ));

        console.log("\n=== SYSTEM PRESERVATION ===");

        console.table({

            total_evidence: records.rowCount,

            current_registration_events:
                events.length,

            current_event_hash_matches:
                results.filter(
                    r => r.current_event_hash === "MATCH"
                ).length,

            current_receipts_verified:
                results.filter(
                    r => r.current_receipt === "PASS"
                ).length,

            initial_block: initialBlock,

            final_block: finalBlock,

            pending_nonce: nonce,

            blockchain_unchanged:
                initialBlock === finalBlock,

            mode: "READ ONLY"

        });

        if (
            initialBlock !== finalBlock ||
            results.some(
                r =>
                    r.current_event_hash !== "MATCH" ||
                    r.current_receipt !== "PASS"
            )
        ) {
            process.exitCode = 1;
        }

    } catch (error) {

        console.error(
            "Diagnostic failed:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        await pool.end();

        provider.destroy();

    }

}

inspect();
