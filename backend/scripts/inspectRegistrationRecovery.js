const pool = require("../src/db");
const { contract, provider, wallet } = require("../src/blockchain");

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

async function calculateHash(filePath) {

    const hash = crypto.createHash("sha256");

    for await (const chunk of fs.createReadStream(filePath)) {
        hash.update(chunk);
    }

    return hash.digest("hex");

}

async function inspectRegistration(entry) {

    const id = entry.evidence_id;

    console.log("\nInspecting:", id);

    const checks = {};

    const existing = await pool.query(
        "SELECT evidence_id FROM evidence WHERE evidence_id = $1",
        [id]
    );

    checks.database_record_missing =
        existing.rowCount === 0;

    checks.recovery_status =
        entry.registration_status === "recovery_required";

    const root = fs.realpathSync(
        path.resolve("uploads/evidence")
    );

    const filePath = path.resolve(entry.storage_path);

    checks.file_exists = fs.existsSync(filePath);

    if (!checks.file_exists) {

        console.log("Evidence file missing");

        return {
            evidence: id,
            result: "BLOCKED",
            checks
        };

    }

    const realPath = fs.realpathSync(filePath);

    checks.storage_path_safe =
        realPath.startsWith(root + path.sep);

    if (!checks.storage_path_safe) {

        return {
            evidence: id,
            result: "BLOCKED",
            checks
        };

    }

    const stats = fs.statSync(realPath);

    checks.regular_file = stats.isFile();

    if (!checks.regular_file) {

        return {
            evidence: id,
            result: "BLOCKED",
            checks
        };

    }

    checks.file_size =
        BigInt(stats.size) ===
        BigInt(entry.file_size_bytes);

    const actualHash = await calculateHash(realPath);

    checks.file_hash =
        actualHash === entry.sha256_hash;

    const contractAddress = await contract.getAddress();

    checks.contract_address =
        entry.contract_address.toLowerCase() ===
        contractAddress.toLowerCase();

    const chainEvidence = await contract.getEvidence(id);

    checks.blockchain_hash =
        chainEvidence[0] === entry.sha256_hash;

    checks.blockchain_integrity =
        await contract.verifyEvidence(
            id,
            actualHash
        );

    const receipt = entry.blockchain_tx_hash
        ? await provider.getTransactionReceipt(
            entry.blockchain_tx_hash
        )
        : null;

    checks.transaction_confirmed =
        receipt?.status === 1;

    checks.transaction_contract =
        receipt?.to?.toLowerCase() ===
        contractAddress.toLowerCase();

    checks.block_number =
        receipt !== null &&
        Number(entry.blockchain_block_number) ===
        receipt.blockNumber;

    const matchingEvents = [];

    if (receipt) {

        for (const log of receipt.logs) {

            if (
                log.address.toLowerCase() !==
                contractAddress.toLowerCase()
            ) {
                continue;
            }

            try {

                const event =
                    contract.interface.parseLog(log);

                if (
                    event?.name === "EvidenceRegistered" &&
                    event.args[0] === id &&
                    event.args[1] === entry.sha256_hash
                ) {

                    matchingEvents.push(event);

                }

            } catch {

                // Ignore unrelated logs.

            }

        }

    }

    checks.registration_event =
        matchingEvents.length === 1;

    const event = matchingEvents[0];

    checks.blockchain_uploader =
        event?.args[4]?.toLowerCase() ===
        chainEvidence[3].toLowerCase();

    checks.registration_timestamp =
        event !== undefined &&
        event.args[5] === chainEvidence[4];

    const block = receipt
        ? await provider.getBlock(receipt.blockNumber)
        : null;

    checks.block_timestamp =
        block !== null &&
        BigInt(block.timestamp) === chainEvidence[4];

    console.table(
        Object.entries(checks).map(([test, valid]) => ({
            test,
            result: valid ? "PASS" : "FAIL"
        }))
    );

    const ready = Object.values(checks).every(
        value => value === true
    );

    console.log("Evidence ID:", id);
    console.log("File:", realPath);
    console.log("SHA-256:", actualHash);
    console.log("Transaction:", entry.blockchain_tx_hash);
    console.log("Block:", receipt?.blockNumber);

    console.log(
        "Original blockchain timestamp:",
        new Date(
            Number(chainEvidence[4]) * 1000
        ).toISOString()
    );

    console.log(
        "Recovery readiness:",
        ready ? "READY" : "BLOCKED"
    );

    return {
        evidence: id,
        result: ready ? "READY" : "BLOCKED",
        checks
    };

}

async function main() {

    try {

        console.log("=== READ-ONLY RECOVERY INSPECTION ===");

        const pending = await pool.query(`
            SELECT *
            FROM evidence_registration_journal
            WHERE registration_status <> 'completed'
            ORDER BY created_at
        `);

        console.log(
            "Incomplete registrations:",
            pending.rowCount
        );

        const results = [];

        for (const entry of pending.rows) {

            try {

                results.push(
                    await inspectRegistration(entry)
                );

            } catch (error) {

                console.error(
                    entry.evidence_id,
                    error.message
                );

                results.push({
                    evidence: entry.evidence_id,
                    result: "BLOCKED"
                });

            }

        }

        console.log("\n=== RECOVERY SUMMARY ===");

        console.table(
            results.map(r => ({
                evidence: r.evidence,
                result: r.result
            }))
        );

        console.log(
            "Ready for recovery:",
            results.filter(
                r => r.result === "READY"
            ).length
        );

        console.log(
            "Blocked registrations:",
            results.filter(
                r => r.result === "BLOCKED"
            ).length
        );

        const db = await pool.query(
            "SELECT COUNT(*) FROM evidence"
        );

        const chain =
            await contract.getTotalEvidenceCount();

        const nonce = await provider.send(
            "eth_getTransactionCount",
            [await wallet.getAddress(), "pending"]
        );

        console.log("\n=== SYSTEM STATUS ===");

        console.log("Database evidence:", db.rows[0].count);
        console.log("Blockchain evidence:", chain.toString());
        console.log("Block:", await provider.getBlockNumber());
        console.log("Pending nonce:", Number(BigInt(nonce)));

        console.log("\nInspection completed.");
        console.log("No database or blockchain records modified.");

        if (results.some(r => r.result === "BLOCKED")) {
            process.exitCode = 1;
        }

    } catch (error) {

        console.error(error.message);
        process.exitCode = 1;

    } finally {

        await pool.end();
        provider.destroy();

    }

}

main();
