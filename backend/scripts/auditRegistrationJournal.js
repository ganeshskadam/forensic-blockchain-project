const pool = require("../src/db");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const {
    contract,
    provider,
    wallet
} = require("../src/blockchain");

async function hashFile(filePath) {

    const hash = crypto.createHash("sha256");

    for await (
        const chunk of fs.createReadStream(filePath)
    ) {
        hash.update(chunk);
    }

    return hash.digest("hex");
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

function normalize(value) {

    return String(value || "").toLowerCase();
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
            FROM evidence_registration_journal
            ORDER BY created_at, evidence_id
        `);

        const results = [];

        console.log(
            "\n=== EVIDENCE REGISTRATION JOURNAL AUDIT ==="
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
                    "journal_completed",
                    journal.registration_status === "completed"
                );

                check(
                    "completion_timestamp",
                    journal.completed_at != null
                );

                check(
                    "valid_sha256",
                    /^[a-f0-9]{64}$/.test(
                        journal.sha256_hash || ""
                    )
                );

                const evidenceResult =
                    await client.query(`
                        SELECT *
                        FROM evidence
                        WHERE evidence_id = $1
                    `, [journal.evidence_id]);

                check(
                    "database_record",
                    evidenceResult.rowCount === 1
                );

                const evidence = evidenceResult.rows[0];
                journal.auditDbTx = evidence?.blockchain_tx_hash;
                journal.auditDbContract = evidence?.contract_address;

                if (!evidence) {

                    throw new Error(
                        "Evidence database record missing"
                    );
                }

                check(
                    "case_match",
                    evidence.case_id === journal.case_id
                );

                check(
                    "uploader_match",
                    evidence.uploaded_by === journal.uploaded_by
                );

                check(
                    "filename_match",
                    evidence.file_name === journal.file_name
                );

                check(
                    "file_type_match",
                    evidence.file_type === journal.file_type
                );

                check(
                    "database_size_match",
                    String(evidence.file_size_bytes) ===
                    String(journal.file_size_bytes)
                );

                check(
                    "database_hash_match",
                    evidence.sha256_hash === journal.sha256_hash
                );

                check(
                    "storage_path_match",
                    evidence.storage_path === journal.storage_path
                );

                check(
                    "transaction_hash_match",
                    normalize(evidence.blockchain_tx_hash) ===
                    normalize(journal.blockchain_tx_hash)
                );

                check(
                    "contract_match",
                    normalize(evidence.contract_address) ===
                    normalize(contractAddress) &&
                    normalize(journal.contract_address) ===
                    normalize(contractAddress)
                );

                const filePath =
                    path.resolve(journal.storage_path);

                const fileExists =
                    fs.existsSync(filePath) &&
                    fs.statSync(filePath).isFile();

                check(
                    "physical_file_available",
                    fileExists
                );

                if (fileExists) {

                    check(
                        "physical_file_size",
                        BigInt(fs.statSync(filePath).size) ===
                        BigInt(journal.file_size_bytes)
                    );

                    check(
                        "physical_file_hash",
                        await hashFile(filePath) ===
                        journal.sha256_hash
                    );

                } else {

                    check("physical_file_size", false);
                    check("physical_file_hash", false);
                }

                const chainRecord =
                    await contract.getEvidence(
                        journal.evidence_id,
                        { blockTag: initialBlock }
                    );

                check(
                    "blockchain_hash",
                    chainRecord[0] === journal.sha256_hash
                );

                const txHash =
                    journal.blockchain_tx_hash;

                check(
                    "valid_transaction_hash",
                    /^0x[a-fA-F0-9]{64}$/.test(
                        txHash || ""
                    )
                );

                const receipt =
                    await provider.getTransactionReceipt(
                        txHash
                    );

                const transaction =
                    await provider.getTransaction(
                        txHash
                    );

                check(
                    "receipt_success",
                    receipt &&
                    receipt.status === 1 &&
                    normalize(receipt.hash) ===
                    normalize(txHash)
                );

                check(
                    "receipt_contract",
                    receipt &&
                    normalize(receipt.to) ===
                    normalize(contractAddress)
                );

                check(
                    "block_number_match",
                    receipt &&
                    String(receipt.blockNumber) ===
                    String(journal.blockchain_block_number)
                );

                check(
                    "transaction_available",
                    transaction &&
                    normalize(transaction.hash) ===
                    normalize(txHash) &&
                    normalize(transaction.to) ===
                    normalize(contractAddress)
                );

                const decoded = transaction
                    ? contract.interface.parseTransaction({
                        data: transaction.data,
                        value: transaction.value
                    })
                    : null;

                check(
                    "transaction_arguments",
                    decoded &&
                    decoded.name === "registerEvidence" &&
                    decoded.args[0] === journal.evidence_id &&
                    decoded.args[1] === journal.sha256_hash
                );

                const events = [];

                if (receipt) {

                    for (const log of receipt.logs) {

                        if (
                            normalize(log.address) !==
                            normalize(contractAddress)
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
                }

                check(
                    "registration_event",
                    events.length === 1 &&
                    events[0].args[0] === journal.evidence_id &&
                    events[0].args[1] === journal.sha256_hash
                );

                const block = receipt
                    ? await provider.getBlock(
                        receipt.blockNumber
                    )
                    : null;

                check(
                    "canonical_block",
                    block &&
                    normalize(block.hash) ===
                    normalize(receipt.blockHash)
                );

                check(
                    "blockchain_event_timestamp",
                    block &&
                    events.length === 1 &&
                    BigInt(events[0].args[5]) ===
                    BigInt(block.timestamp) &&
                    BigInt(chainRecord[4]) ===
                    BigInt(block.timestamp)
                );

            } catch (error) {

                issues.push(error.message);
            }

            let replayVerified = false;
            if (issues.length) {
                try {
                    replayVerified = await require("./verifyJournalReplay")(
                        journal, issues, contract, provider, initialBlock, false
                    );
                } catch {
                    issues.push("replay_proof_unavailable");
                }
            }

            const passed =
                Object.values(checks)
                    .filter(Boolean).length;

            const total = Object.keys(checks).length;

            results.push({
                replay: replayVerified ? "REPLAY_VERIFIED" : "UNVERIFIED_OR_NATIVE",

                evidence_id: journal.evidence_id,

                status: journal.registration_status,

                checks_passed: passed,

                total_checks: total,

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

        console.log("\n=== ISSUES ===");

        const review = results.filter(
            row => row.result !== "PASS"
        );

        if (review.length === 0) {

            console.log("No journal integrity issues.");

        } else {

            for (const row of review) {

                console.log(
                    row.evidence_id + ": " +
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

        console.log("\n=== REGISTRATION JOURNAL SUMMARY ===");

        console.table({

            journal_records: journals.rowCount,

            completed_records: journals.rows.filter(
                r => r.registration_status === "completed"
            ).length,

            fully_verified: results.filter(
                r => r.result === "PASS"
            ).length,

            requires_review: review.length,

            total_checks: totalChecks,

            passed_checks: passedChecks,

            failed_checks: totalChecks - passedChecks,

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

        await client.query("COMMIT");

        if (
            journals.rowCount === 0 ||
            review.some(row => row.replay !== "REPLAY_VERIFIED") ||
            initialBlock !== finalBlock ||
            initialNonce !== finalNonce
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
