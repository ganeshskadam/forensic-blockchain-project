const pool = require("../src/db");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const {
    contract,
    provider,
    wallet
} = require("../src/blockchain");

function hashFile(filePath) {

    return new Promise((resolve, reject) => {

        const hash = crypto.createHash("sha256");

        const stream = fs.createReadStream(filePath);

        stream.on("data", chunk => hash.update(chunk));

        stream.on("error", reject);

        stream.on("end", () => {
            resolve(hash.digest("hex"));
        });

    });

}

async function audit() {

    const results = [];

    try {

        const records = await pool.query(`
            SELECT *
            FROM evidence
            ORDER BY evidence_id
        `);

        const contractAddress =
            await contract.getAddress();

        const chainCount =
            await contract.getTotalEvidenceCount();

        const initialBlock = Number(BigInt(
            await provider.send("eth_blockNumber", [])
        ));

        console.log("\n=== EVIDENCE INTEGRITY AUDIT ===");

        console.log("Database evidence:", records.rowCount);

        console.log(
            "Blockchain evidence:",
            chainCount.toString()
        );

        for (const row of records.rows) {

            const issues = [];

            const validHash =
                /^[a-fA-F0-9]{64}$/.test(
                    row.sha256_hash || ""
                );

            let fileStatus = "NOT CHECKED";
            let hashStatus = "NOT CHECKED";
            let chainStatus = "NOT CHECKED";
            let receiptStatus = "NOT CHECKED";
            let eventStatus = "NOT CHECKED";
            let sizeStatus = "NOT CHECKED";

            if (!validHash) {

                issues.push("Invalid SHA-256 format");

            }

            // Physical file verification.
            try {

                if (!row.storage_path) {

                    fileStatus = "MISSING PATH";

                    issues.push("Storage path unavailable");

                } else {

                    const filePath = path.resolve(
                        row.storage_path
                    );

                    if (!fs.existsSync(filePath)) {

                        fileStatus = "MISSING";

                        issues.push("Physical file missing");

                    } else if (
                        !fs.statSync(filePath).isFile()
                    ) {

                        fileStatus = "INVALID";

                        issues.push("Storage path is not a file");

                    } else {

                        fileStatus = "PASS";

                        const actualHash =
                            await hashFile(filePath);

                        hashStatus =
                            validHash &&
                            actualHash.toLowerCase() ===
                            row.sha256_hash.toLowerCase()
                                ? "PASS"
                                : "FAIL";

                        if (hashStatus !== "PASS") {

                            issues.push("Physical file hash mismatch");

                        }

                        sizeStatus =
                            row.file_size_bytes == null
                                ? "UNAVAILABLE"
                                : BigInt(
                                    fs.statSync(filePath).size
                                  ) === BigInt(
                                    row.file_size_bytes
                                  )
                                    ? "PASS"
                                    : "FAIL";

                        if (sizeStatus !== "PASS") {

                            issues.push("File size not verified");

                        }

                    }

                }

            } catch (error) {

                fileStatus = "ERROR";

                issues.push(
                    "File check: " + error.message
                );

            }

            // Blockchain evidence verification.
            try {

                const chainRecord =
                    await contract.getEvidence(
                        row.evidence_id
                    );

                chainStatus =
                    chainRecord[0] === row.sha256_hash
                        ? "PASS"
                        : "FAIL";

                if (chainStatus !== "PASS") {

                    issues.push("Blockchain hash mismatch");

                }

            } catch (error) {

                chainStatus = "ERROR";

                issues.push(
                    "Blockchain record unavailable"
                );

            }

            // Original transaction receipt verification.
            try {

                if (
                    !/^0x[a-fA-F0-9]{64}$/.test(
                        row.blockchain_tx_hash || ""
                    )
                ) {

                    receiptStatus = "UNAVAILABLE";

                    issues.push("Invalid transaction hash");

                } else {

                    const receipt =
                        await provider.getTransactionReceipt(
                            row.blockchain_tx_hash
                        );

                    const validReceipt =
                        receipt &&
                        receipt.status === 1 &&
                        receipt.to?.toLowerCase() ===
                            contractAddress.toLowerCase() &&
                        row.contract_address?.toLowerCase() ===
                            contractAddress.toLowerCase();

                    receiptStatus =
                        validReceipt ? "PASS" : "FAIL";

                    if (!validReceipt) {

                        issues.push(
                            "Original receipt or contract mismatch"
                        );

                    } else {

                        const events = [];

                        for (const log of receipt.logs) {

                            if (
                                log.address.toLowerCase() !==
                                contractAddress.toLowerCase()
                            ) {
                                continue;
                            }

                            try {

                                const parsed =
                                    contract.interface.parseLog({
                                        topics: log.topics,
                                        data: log.data
                                    });

                                if (
                                    parsed?.name ===
                                    "EvidenceRegistered"
                                ) {
                                    events.push(parsed);
                                }

                            } catch (_) {}

                        }

                        eventStatus =
                            events.length === 1 &&
                            events[0].args[0] ===
                                row.evidence_id &&
                            events[0].args[1] ===
                                row.sha256_hash
                                    ? "PASS"
                                    : "FAIL";

                        if (eventStatus !== "PASS") {

                            issues.push(
                                "Registration event mismatch"
                            );

                        }

                    }

                }

            } catch (error) {

                receiptStatus = "ERROR";

                issues.push(
                    "Receipt check: " + error.message
                );

            }

            results.push({

                evidence_id: row.evidence_id,

                valid_sha256: validHash ? "PASS" : "FAIL",

                file: fileStatus,

                size: sizeStatus,

                file_hash: hashStatus,

                blockchain: chainStatus,

                receipt: receiptStatus,

                event: eventStatus,

                result:
                    issues.length === 0
                        ? "PASS"
                        : "REVIEW",

                issues

            });

        }

        console.log("\n=== ALL EVIDENCE RESULTS ===");

        console.table(
            results.map(({ issues, ...row }) => row)
        );

        const review = results.filter(
            row => row.result !== "PASS"
        );

        console.log("\n=== RECORDS REQUIRING REVIEW ===");

        for (const row of review) {

            console.log(
                row.evidence_id + ": " +
                row.issues.join("; ")
            );

        }

        const finalBlock = Number(BigInt(
            await provider.send("eth_blockNumber", [])
        ));

        const nonce = Number(BigInt(
            await provider.send(
                "eth_getTransactionCount",
                [await wallet.getAddress(), "pending"]
            )
        ));

        console.log("\n=== EVIDENCE AUDIT SUMMARY ===");

        console.table({

            total_evidence: results.length,

            fully_verified:
                results.filter(
                    r => r.result === "PASS"
                ).length,

            requires_review: review.length,

            valid_sha256:
                results.filter(
                    r => r.valid_sha256 === "PASS"
                ).length,

            invalid_sha256:
                results.filter(
                    r => r.valid_sha256 === "FAIL"
                ).length,

            physical_files_available:
                results.filter(
                    r => r.file === "PASS"
                ).length,

            file_hashes_verified:
                results.filter(
                    r => r.file_hash === "PASS"
                ).length,

            file_sizes_verified:
                results.filter(
                    r => r.size === "PASS"
                ).length,

            blockchain_hashes_matched:
                results.filter(
                    r => r.blockchain === "PASS"
                ).length,

            receipts_verified:
                results.filter(
                    r => r.receipt === "PASS"
                ).length,

            registration_events_verified:
                results.filter(
                    r => r.event === "PASS"
                ).length,

            database_blockchain_count_match:
                BigInt(records.rowCount) === chainCount,

            blockchain_block: finalBlock,

            pending_nonce: nonce,

            blockchain_block_unchanged:
                initialBlock === finalBlock,

            mode: "READ ONLY"

        });

        if (
            review.length > 0 ||
            BigInt(records.rowCount) !== chainCount ||
            initialBlock !== finalBlock
        ) {
            process.exitCode = 1;
        }

        console.log(
            "\nAudit completed. No records modified."
        );

    } catch (error) {

        console.error("Audit failed:", error.message);

        process.exitCode = 1;

    } finally {

        await pool.end();

        provider.destroy();

    }

}

audit();
