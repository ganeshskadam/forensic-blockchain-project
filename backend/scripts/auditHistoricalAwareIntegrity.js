const pool = require("../src/db");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const {
    contract,
    provider,
    wallet
} = require("../src/blockchain");

const validSHA256 = value =>
    /^[a-fA-F0-9]{64}$/.test(value || "");

const validTxHash = value =>
    /^0x[a-fA-F0-9]{64}$/.test(value || "");

const sameAddress = (a, b) =>
    Boolean(a && b) &&
    a.toLowerCase() === b.toLowerCase();

async function hashFile(filePath) {
    const hash = crypto.createHash("sha256");

    for await (const chunk of fs.createReadStream(filePath)) {
        hash.update(chunk);
    }

    return hash.digest("hex");
}

async function getBlockNumber() {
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

function verifyReceipt(receipt, row, address, txHash) {

    if (!receipt ||
        receipt.status !== 1 ||
        !sameAddress(receipt.to, address) ||
        receipt.hash.toLowerCase() !== txHash.toLowerCase()) {
        return false;
    }

    const events = [];

    for (const log of receipt.logs) {

        if (!sameAddress(log.address, address)) {
            continue;
        }

        try {
            const parsed = contract.interface.parseLog({
                topics: log.topics,
                data: log.data
            });

            if (parsed?.name === "EvidenceRegistered") {
                events.push(parsed);
            }
        } catch (_) {}
    }

    return events.length === 1 &&
        String(events[0].args[0]) === row.evidence_id &&
        String(events[0].args[1]) === row.sha256_hash;
}

async function audit() {

    let client;

    try {

        const initialBlock = await getBlockNumber();
        const initialNonce = await getNonce();

        const address = await contract.getAddress();

        client = await pool.connect();

        await client.query(
            "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        );

        const records = await client.query(`
            SELECT *
            FROM evidence
            ORDER BY evidence_id
        `);

        const chainCount =
            await contract.getTotalEvidenceCount({
                blockTag: initialBlock
            });

        const events = await contract.queryFilter(
            contract.filters.EvidenceRegistered(),
            0,
            initialBlock
        );

        const eventMap = new Map();

        for (const event of events) {

            const id = String(event.args[0]);

            if (!eventMap.has(id)) {
                eventMap.set(id, []);
            }

            eventMap.get(id).push(event);
        }

        const results = [];

        for (const row of records.rows) {

            const issues = [];

            const validHash = validSHA256(row.sha256_hash);

            let fileStatus = "NOT CHECKED";
            let hashStatus = "NOT CHECKED";
            let sizeStatus = "NOT CHECKED";

            let blockchainStatus = "FAIL";
            let currentReceiptStatus = "FAIL";
            let originalReceiptStatus = "UNAVAILABLE";

            let currentTransaction = null;
            let registrationBlock = null;

            if (!validHash) {
                issues.push("Invalid registered SHA-256");
            }

            // Physical evidence verification.

            try {

                if (!row.storage_path) {

                    fileStatus = "MISSING PATH";

                } else {

                    const filePath = path.resolve(
                        __dirname,
                        "..",
                        row.storage_path
                    );

                    if (!fs.existsSync(filePath)) {

                        fileStatus = "MISSING";

                    } else {

                        const before = fs.statSync(filePath);

                        if (!before.isFile()) {

                            fileStatus = "INVALID";

                        } else {

                            const actualHash =
                                await hashFile(filePath);

                            const after = fs.statSync(filePath);

                            if (
                                before.size !== after.size ||
                                before.mtimeMs !== after.mtimeMs ||
                                before.ctimeMs !== after.ctimeMs ||
                                before.ino !== after.ino
                            ) {

                                fileStatus = "CHANGED DURING AUDIT";

                            } else {

                                fileStatus = "PASS";

                                hashStatus =
                                    validHash &&
                                    actualHash.toLowerCase() ===
                                    row.sha256_hash.toLowerCase()
                                        ? "PASS"
                                        : "FAIL";

                                sizeStatus =
                                    row.file_size_bytes != null &&
                                    BigInt(after.size) ===
                                    BigInt(row.file_size_bytes)
                                        ? "PASS"
                                        : "FAIL";
                            }
                        }
                    }
                }

            } catch (error) {

                fileStatus = "ERROR";

                issues.push(
                    "File check: " + error.message
                );
            }

            if (fileStatus !== "PASS") {
                issues.push("Physical file: " + fileStatus);
            }

            if (hashStatus !== "PASS") {
                issues.push("File hash: " + hashStatus);
            }

            if (sizeStatus !== "PASS") {
                issues.push("File size: " + sizeStatus);
            }

            // Current blockchain state.

            try {

                const chainRecord =
                    await contract.getEvidence(
                        row.evidence_id,
                        { blockTag: initialBlock }
                    );

                blockchainStatus =
                    String(chainRecord[0]) === row.sha256_hash
                        ? "PASS"
                        : "FAIL";

            } catch (error) {

                blockchainStatus = "ERROR";

                issues.push(
                    "Blockchain record unavailable"
                );
            }

            // Current registration event and receipt.

            const matches =
                eventMap.get(row.evidence_id) || [];

            if (matches.length === 1) {

                const event = matches[0];

                currentTransaction =
                    event.transactionHash;

                registrationBlock =
                    event.blockNumber;

                try {

                    const receipt =
                        await provider.getTransactionReceipt(
                            currentTransaction
                        );

                    const eventMatches =
                        String(event.args[1]) ===
                        row.sha256_hash;

                    currentReceiptStatus =
                        eventMatches &&
                        verifyReceipt(
                            receipt,
                            row,
                            address,
                            currentTransaction
                        ) &&
                        receipt.blockHash === event.blockHash &&
                        receipt.blockNumber === event.blockNumber
                            ? "PASS"
                            : "FAIL";

                } catch (error) {

                    currentReceiptStatus = "ERROR";
                }

            } else {

                issues.push(
                    "Registration event count: " +
                    matches.length
                );
            }

            // Original stored transaction verification.

            const originalTransaction =
                row.blockchain_tx_hash || "";

            try {

                if (!validTxHash(originalTransaction)) {

                    originalReceiptStatus =
                        "INVALID REFERENCE";

                } else {

                    const originalReceipt =
                        await provider.getTransactionReceipt(
                            originalTransaction
                        );

                    if (!originalReceipt) {

                        originalReceiptStatus =
                            "UNAVAILABLE";

                    } else {

                        originalReceiptStatus =
                            sameAddress(
                                row.contract_address,
                                address
                            ) &&
                            verifyReceipt(
                                originalReceipt,
                                row,
                                address,
                                originalTransaction
                            )
                                ? "PASS"
                                : "FAIL";
                    }
                }

            } catch (error) {

                originalReceiptStatus = "ERROR";
            }

            const sameTransaction =
                Boolean(currentTransaction) &&
                originalTransaction.toLowerCase() ===
                currentTransaction.toLowerCase();

            const physicalIntegrity =
                validHash &&
                fileStatus === "PASS" &&
                hashStatus === "PASS" &&
                sizeStatus === "PASS";

            const currentBlockchainIntegrity =
                blockchainStatus === "PASS" &&
                currentReceiptStatus === "PASS";

            let classification;

            if (!validHash) {

                classification =
                    "INVALID_LEGACY_EVIDENCE";

            } else if (!physicalIntegrity) {

                classification =
                    "FILE_INTEGRITY_FAILED";

            } else if (!currentBlockchainIntegrity) {

                classification =
                    "BLOCKCHAIN_VERIFICATION_FAILED";

            } else if (
                originalReceiptStatus === "PASS" &&
                sameTransaction
            ) {

                classification =
                    "FULLY_VERIFIED";

            } else if (
                originalReceiptStatus === "UNAVAILABLE" &&
                !sameTransaction &&
                sameAddress(row.contract_address, address)
            ) {

                classification =
                    "HISTORICAL_RECEIPT_UNAVAILABLE";

            } else {

                classification =
                    "TRANSACTION_REFERENCE_REVIEW";
            }

            if (blockchainStatus !== "PASS") {
                issues.push("Blockchain hash not verified");
            }

            if (currentReceiptStatus !== "PASS") {
                issues.push("Current receipt not verified");
            }

            if (originalReceiptStatus !== "PASS") {
                issues.push(
                    "Original receipt: " +
                    originalReceiptStatus
                );
            }

            results.push({

                evidence_id: row.evidence_id,

                valid_sha256: validHash ? "PASS" : "FAIL",

                file: fileStatus,

                file_hash: hashStatus,

                file_size: sizeStatus,

                blockchain: blockchainStatus,

                current_receipt: currentReceiptStatus,

                original_receipt: originalReceiptStatus,

                current_block: registrationBlock,

                same_transaction: sameTransaction,

                classification,

                issues
            });
        }

        await client.query("COMMIT");

        console.log(
            "\n=== HISTORICAL-AWARE EVIDENCE AUDIT ==="
        );

        console.table(
            results.map(({ issues, ...row }) => row)
        );

        const counts = {};

        for (const row of results) {

            counts[row.classification] =
                (counts[row.classification] || 0) + 1;
        }

        console.log("\n=== CLASSIFICATION SUMMARY ===");

        console.table(counts);

        console.log("\n=== INTEGRITY ISSUES ===");

        for (const row of results) {

            if (
                row.classification !== "FULLY_VERIFIED" &&
                row.classification !==
                    "HISTORICAL_RECEIPT_UNAVAILABLE"
            ) {

                console.log(
                    row.evidence_id + ": " +
                    row.issues.join("; ")
                );
            }
        }

        const finalBlock = await getBlockNumber();
        const finalNonce = await getNonce();

        const countMatches =
            BigInt(records.rowCount) === chainCount;

        const eventsMatch =
            events.length === records.rowCount &&
            eventMap.size === records.rowCount;

        console.log("\n=== SYSTEM PRESERVATION ===");

        console.table({

            database_evidence: records.rowCount,

            blockchain_evidence: chainCount.toString(),

            registration_events: events.length,

            physical_hashes_verified:
                results.filter(
                    r => r.file_hash === "PASS"
                ).length,

            current_blockchain_hashes_verified:
                results.filter(
                    r => r.blockchain === "PASS"
                ).length,

            current_receipts_verified:
                results.filter(
                    r => r.current_receipt === "PASS"
                ).length,

            original_receipts_verified:
                results.filter(
                    r => r.original_receipt === "PASS"
                ).length,

            database_blockchain_count_match:
                countMatches,

            registration_event_count_match:
                eventsMatch,

            initial_block: initialBlock,

            final_block: finalBlock,

            initial_nonce: initialNonce,

            final_nonce: finalNonce,

            blockchain_unchanged:
                initialBlock === finalBlock,

            nonce_unchanged:
                initialNonce === finalNonce,

            mode: "READ ONLY"
        });

        if (
            !countMatches ||
            !eventsMatch ||
            initialBlock !== finalBlock ||
            initialNonce !== finalNonce ||
            results.some(
                r => r.classification !== "FULLY_VERIFIED"
            )
        ) {
            process.exitCode = 1;
        }

        console.log(
            "\nAudit completed. No evidence records modified."
        );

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
