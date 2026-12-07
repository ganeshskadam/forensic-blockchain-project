const pool = require("../src/db");
const { contract, provider, wallet } = require("../src/blockchain");

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

process.chdir(path.resolve(__dirname, ".."));

const evidenceId = process.argv[2];
const apply = process.argv.includes("--apply");

function requireCheck(condition, message) {
    if (!condition) {
        throw new Error(message);
    }
}

async function calculateHash(filePath) {
    const hash = crypto.createHash("sha256");

    for await (const chunk of fs.createReadStream(filePath)) {
        hash.update(chunk);
    }

    return hash.digest("hex");
}

async function verifyRegistration(entry) {

    const id = entry.evidence_id;

    requireCheck(
        /^[a-f0-9]{64}$/i.test(entry.sha256_hash),
        "Invalid journal SHA-256"
    );

    const root = fs.realpathSync(
        path.resolve("uploads/evidence")
    );

    const filePath = fs.realpathSync(
        path.resolve(entry.storage_path)
    );

    requireCheck(
        filePath.startsWith(root + path.sep),
        "Unsafe evidence storage path"
    );

    const stats = fs.statSync(filePath);

    requireCheck(
        stats.isFile(),
        "Evidence is not a regular file"
    );

    requireCheck(
        BigInt(stats.size) === BigInt(entry.file_size_bytes),
        "Evidence file size mismatch"
    );

    const hash = await calculateHash(filePath);

    requireCheck(
        hash === entry.sha256_hash,
        "Evidence SHA-256 mismatch"
    );

    const address = await contract.getAddress();

    requireCheck(
        address.toLowerCase() ===
        entry.contract_address.toLowerCase(),
        "Contract address mismatch"
    );

    const chain = await contract.getEvidence(id);

    requireCheck(
        chain[0] === hash,
        "Blockchain evidence hash mismatch"
    );

    requireCheck(
        await contract.verifyEvidence(id, hash),
        "Blockchain integrity verification failed"
    );

    requireCheck(
        Boolean(entry.blockchain_tx_hash),
        "Transaction hash unavailable"
    );

    const receipt = await provider.getTransactionReceipt(
        entry.blockchain_tx_hash
    );

    requireCheck(
        receipt?.status === 1,
        "Transaction is not confirmed"
    );

    requireCheck(
        receipt.to?.toLowerCase() === address.toLowerCase(),
        "Transaction contract mismatch"
    );

    requireCheck(
        receipt.blockNumber ===
        Number(entry.blockchain_block_number),
        "Transaction block mismatch"
    );

    const events = [];

    for (const log of receipt.logs) {

        if (
            log.address.toLowerCase() !==
            address.toLowerCase()
        ) {
            continue;
        }

        try {

            const event = contract.interface.parseLog(log);

            if (
                event?.name === "EvidenceRegistered" &&
                event.args[0] === id &&
                event.args[1] === hash
            ) {
                events.push(event);
            }

        } catch {
            // Ignore unrelated logs.
        }

    }

    requireCheck(
        events.length === 1,
        "Matching registration event not found uniquely"
    );

    const event = events[0];

    requireCheck(
        event.args[4].toLowerCase() ===
        chain[3].toLowerCase(),
        "Blockchain uploader mismatch"
    );

    requireCheck(
        receipt.from.toLowerCase() ===
        chain[3].toLowerCase(),
        "Transaction sender mismatch"
    );

    requireCheck(
        event.args[5] === chain[4],
        "Registration timestamp mismatch"
    );

    const block = await provider.getBlock(
        receipt.blockNumber
    );

    requireCheck(
        block !== null &&
        block.hash === receipt.blockHash &&
        BigInt(block.timestamp) === chain[4],
        "Blockchain block verification failed"
    );

    const timestamp = new Date(
        Number(chain[4]) * 1000
    ).toISOString();

    console.log("Evidence file:", filePath);
    console.log("SHA-256:", hash);
    console.log("Transaction:", entry.blockchain_tx_hash);
    console.log("Block:", receipt.blockNumber);
    console.log("Original timestamp:", timestamp);
    console.log("File and blockchain verification: PASS");

    return {
        filePath,
        timestamp,
        hash
    };

}

async function recover() {

    let client;

    try {

        requireCheck(
            Boolean(evidenceId),
            "Usage: node scripts/recoverRegistration.js EVIDENCE_ID [--apply]"
        );

        console.log(
            "Mode:",
            apply ? "APPLY RECOVERY" : "READ-ONLY"
        );

        const nonceBefore = await provider.send(
            "eth_getTransactionCount",
            [await wallet.getAddress(), "pending"]
        );

        const blockBefore = await provider.send(
            "eth_blockNumber", []
        );

        client = await pool.connect();

        await client.query("BEGIN");

        const journal = await client.query(`
            SELECT *
            FROM evidence_registration_journal
            WHERE evidence_id = $1
            FOR UPDATE
        `, [evidenceId]);

        requireCheck(
            journal.rowCount === 1,
            "Registration journal not found"
        );

        const entry = journal.rows[0];

        const existing = await client.query(`
            SELECT *
            FROM evidence
            WHERE evidence_id = $1
        `, [evidenceId]);

        if (entry.registration_status === "completed") {

            requireCheck(
                existing.rowCount === 1 &&
                existing.rows[0].sha256_hash ===
                    entry.sha256_hash &&
                existing.rows[0].blockchain_tx_hash ===
                    entry.blockchain_tx_hash &&
                existing.rows[0].storage_path ===
                    entry.storage_path,
                "Completed registration is inconsistent"
            );

            await verifyRegistration(entry);

            await client.query("ROLLBACK");

            console.log("ALREADY RECOVERED / COMPLETED");
            console.log("No records modified.");

            return;

        }

        requireCheck(
            ["confirmed", "recovery_required"].includes(
                entry.registration_status
            ),
            "Journal status is not eligible for recovery"
        );

        requireCheck(
            existing.rowCount === 0,
            "Evidence record already exists; manual review required"
        );

        const verified = await verifyRegistration(entry);

        const caseResult = await client.query(
            "SELECT case_id FROM cases WHERE case_id = $1",
            [entry.case_id]
        );

        const userResult = await client.query(
            "SELECT user_id FROM users WHERE user_id = $1",
            [entry.uploaded_by]
        );

        requireCheck(
            caseResult.rowCount === 1,
            "Original case not found"
        );

        requireCheck(
            userResult.rowCount === 1,
            "Original uploader not found"
        );

        console.log("Original case and uploader: PASS");

        if (!apply) {

            await client.query("ROLLBACK");

            console.log("RECOVERY READY");
            console.log("No records modified.");
            console.log("Use --apply to perform recovery.");

            return;

        }

        const inserted = await client.query(`
            INSERT INTO evidence (
                evidence_id,
                case_id,
                file_name,
                file_type,
                file_size_bytes,
                sha256_hash,
                storage_path,
                uploaded_by,
                blockchain_tx_hash,
                contract_address,
                uploaded_at
            )
            VALUES (
                $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
                $11::timestamptz AT TIME ZONE 'Asia/Kolkata'
            )
            RETURNING evidence_id
        `, [
            entry.evidence_id,
            entry.case_id,
            entry.file_name,
            entry.file_type,
            entry.file_size_bytes,
            entry.sha256_hash,
            entry.storage_path,
            entry.uploaded_by,
            entry.blockchain_tx_hash,
            entry.contract_address,
            verified.timestamp
        ]);

        requireCheck(
            inserted.rowCount === 1,
            "Evidence restoration failed"
        );

        const updated = await client.query(`
            UPDATE evidence_registration_journal
            SET registration_status = 'completed',
                completed_at = NOW(),
                updated_at = NOW(),
                last_error = NULL
            WHERE evidence_id = $1
              AND registration_status IN (
                  'confirmed',
                  'recovery_required'
              )
        `, [evidenceId]);

        requireCheck(
            updated.rowCount === 1,
            "Journal completion failed"
        );

        await client.query("COMMIT");

        console.log("\nDATABASE RECOVERY: SUCCESS");
        console.log("Recovered evidence:", evidenceId);
        console.log("Original timestamp preserved.");
        console.log("Registration journal completed.");

        const nonceAfter = await provider.send(
            "eth_getTransactionCount",
            [await wallet.getAddress(), "pending"]
        );

        const blockAfter = await provider.send(
            "eth_blockNumber", []
        );

        console.log(
            "Blockchain nonce unchanged:",
            nonceBefore === nonceAfter ? "PASS" : "CHANGED"
        );

        console.log(
            "Blockchain block unchanged:",
            blockBefore === blockAfter ? "PASS" : "CHANGED"
        );

    } catch (error) {

        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Recovery stopped:", error.message);
        console.error("Inspect journal status before retrying.");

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
