const pool = require("../src/db");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const {
    provider,
    contract,
    wallet
} = require("../src/blockchain");

function isObject(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function validScore(value) {
    return typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0 &&
        value <= 100;
}

async function hashFile(filePath) {
    const hash = crypto.createHash("sha256");

    for await (const chunk of fs.createReadStream(filePath)) {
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

async function inspectEvidence(row) {

    if (!row.evidence_exists) {
        return "ORPHAN_ANALYSIS";
    }

    if (!/^[a-fA-F0-9]{64}$/.test(
        row.sha256_hash || ""
    )) {
        return "INVALID_REGISTERED_HASH";
    }

    if (!row.storage_path) {
        return "MISSING_FILE";
    }

    try {
        const filePath = path.resolve(row.storage_path);

        if (!fs.existsSync(filePath)) {
            return "MISSING_FILE";
        }

        const before = fs.statSync(filePath);

        if (!before.isFile()) {
            return "INVALID_FILE";
        }

        const actualHash = await hashFile(filePath);
        const after = fs.statSync(filePath);

        if (
            before.size !== after.size ||
            before.mtimeMs !== after.mtimeMs ||
            before.ino !== after.ino
        ) {
            return "FILE_CHANGED_DURING_AUDIT";
        }

        if (
            actualHash.toLowerCase() !==
            row.sha256_hash.toLowerCase()
        ) {
            return "FILE_HASH_MISMATCH";
        }

        if (
            row.file_size_bytes == null ||
            BigInt(after.size) !== BigInt(row.file_size_bytes)
        ) {
            return "FILE_SIZE_MISMATCH";
        }

        const chainRecord = await contract.getEvidence(
            row.evidence_id
        );

        if (chainRecord[0] !== row.sha256_hash) {
            return "BLOCKCHAIN_HASH_MISMATCH";
        }

        return "PASS";

    } catch (error) {
        return "ERROR: " + error.message;
    }
}

async function audit() {

    let client;

    try {

        const initialBlock = await getBlock();
        const initialNonce = await getNonce();

        client = await pool.connect();

        await client.query(
            "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        );

        const evidence = await client.query(`
            SELECT
                evidence_id,
                TRUE AS evidence_exists,
                file_name,
                storage_path,
                sha256_hash,
                file_size_bytes,
                uploaded_at
            FROM evidence
            ORDER BY evidence_id
        `);

        const analyses = await client.query(`
            SELECT
                a.*,
                e.uploaded_at,
                e.evidence_id IS NOT NULL AS evidence_exists
            FROM ai_analysis a
            LEFT JOIN evidence e
                ON e.evidence_id = a.evidence_id
            ORDER BY a.analysis_id
        `);

        const integrity = new Map();

        console.log("\n=== CHECKING PHYSICAL EVIDENCE ===");

        for (const row of evidence.rows) {
            integrity.set(
                row.evidence_id,
                await inspectEvidence(row)
            );
        }

        const results = [];
        const analyzedIds = new Set();

        for (const row of analyses.rows) {

            const details = row.analysis_details;
            const issues = [];

            analyzedIds.add(row.evidence_id);

            const confidence = Number(
                row.confidence_score
            );

            const format =
                row.model_used === "Test AI Model"
                    ? "LEGACY_TEST"
                    : details?.confidence_available === false
                        ? "IMPROVED_SCREENING"
                        : "LEGACY_SCREENING";

            const evidenceIntegrity =
                integrity.get(row.evidence_id) ||
                "ORPHAN_ANALYSIS";

            const checks = {

                evidence_exists:
                    row.evidence_exists === true,

                json_object:
                    isObject(details),

                result_available:
                    typeof row.ai_result === "string" &&
                    row.ai_result.trim().length > 0,

                confidence_range:
                    row.confidence_score != null &&
                    validScore(confidence),

                model_available:
                    typeof row.model_used === "string" &&
                    row.model_used.trim().length > 0,

                timestamp_available:
                    row.analyzed_at != null &&
                    Number.isFinite(
                        new Date(row.analyzed_at).getTime()
                    ),

                evidence_integrity:
                    evidenceIntegrity === "PASS"
            };

            if (format === "IMPROVED_SCREENING") {

                const risk = details.risk_score;

                const expectedLevel =
                    risk >= 60 ? "HIGH" :
                    risk >= 30 ? "MEDIUM" :
                    "LOW";

                const expectedResult =
                    risk >= 60 ? "SUSPICIOUS" :
                    risk >= 30 ? "REVIEW_REQUIRED" :
                    "NO_OBVIOUS_ISSUES_DETECTED";

                Object.assign(checks, {

                    risk_score_valid:
                        validScore(risk),

                    risk_level_consistent:
                        details.risk_level === expectedLevel,

                    result_consistent:
                        row.ai_result === expectedResult,

                    overall_result_consistent:
                        details.overall_result === row.ai_result,

                    integrity_result_available:
                        typeof details.integrity_result === "string",

                    confidence_unavailable:
                        details.confidence_available === false,

                    confidence_placeholder:
                        confidence === 0,

                    integrity_confidence_placeholder:
                        details.integrity_confidence === 0,

                    reasons_array:
                        Array.isArray(details.reasons),

                    limitations_available:
                        Array.isArray(details.limitations) &&
                        details.limitations.length > 0,

                    synthetic_screening_object:
                        isObject(details.synthetic_screening),

                    forensic_details_object:
                        isObject(details.forensic_analysis)
                });

                const forensic = details.forensic_analysis;

                if (
                    isObject(forensic) &&
                    forensic.structural_risk_score != null &&
                    forensic.metadata_risk_score != null
                ) {

                    checks.structural_risk_valid =
                        validScore(forensic.structural_risk_score);

                    checks.metadata_risk_valid =
                        validScore(forensic.metadata_risk_score);

                    checks.combined_risk_consistent =
                        risk === Math.max(
                            forensic.structural_risk_score,
                            forensic.metadata_risk_score
                        );
                }
            }

            for (const [name, passed] of Object.entries(checks)) {
                if (!passed) {
                    issues.push(name);
                }
            }

            const timestampStatus =
                row.analyzed_at && row.uploaded_at
                    ? new Date(row.analyzed_at) >=
                      new Date(row.uploaded_at)
                        ? "PASS"
                        : "TIMESTAMP_REVIEW"
                    : "UNAVAILABLE";

            if (timestampStatus !== "PASS") {
                issues.push(timestampStatus);
            }

            let classification;

            if (evidenceIntegrity !== "PASS") {
                classification = "EVIDENCE_INTEGRITY_REVIEW";
            } else if (issues.length > 0) {
                classification = "CONSISTENCY_REVIEW";
            } else if (format === "LEGACY_TEST") {
                classification = "LEGACY_TEST_REVIEW";
            } else if (format === "LEGACY_SCREENING") {
                classification = "LEGACY_FORMAT_REVIEW";
            } else {
                classification = "SCREENING_CONSISTENT";
            }

            results.push({
                analysis_id: row.analysis_id,
                evidence_id: row.evidence_id,
                format,
                risk_score: details?.risk_score ?? null,
                confidence,
                evidence_integrity: evidenceIntegrity,
                timestamp: timestampStatus,
                checks_passed:
                    Object.values(checks).filter(Boolean).length,
                total_checks:
                    Object.keys(checks).length,
                classification,
                issues
            });
        }

        console.log("\n=== ALL AI AUDIT RESULTS ===");

        console.table(
            results.map(({ issues, ...row }) => row)
        );

        console.log("\n=== AI CONSISTENCY ISSUES ===");

        for (const row of results) {
            if (row.issues.length > 0) {
                console.log(
                    row.analysis_id + " | " +
                    row.evidence_id + ": " +
                    row.issues.join("; ")
                );
            }
        }

        const missing = evidence.rows
            .filter(row => !analyzedIds.has(row.evidence_id))
            .map(row => ({
                evidence_id: row.evidence_id,
                file_name: row.file_name,
                integrity: integrity.get(row.evidence_id),
                recommendation:
                    integrity.get(row.evidence_id) === "PASS"
                        ? "ELIGIBLE_FOR_SCREENING_REVIEW"
                        : "DO_NOT_ANALYZE_AS_VERIFIED_EVIDENCE"
            }));

        console.log("\n=== EVIDENCE WITHOUT ANALYSIS ===");

        console.table(missing);

        const history = await client.query(`
            SELECT
                evidence_id,
                COUNT(*) AS analysis_count,
                ARRAY_AGG(
                    analysis_id
                    ORDER BY analyzed_at, analysis_id
                ) AS analysis_ids
            FROM ai_analysis
            GROUP BY evidence_id
            HAVING COUNT(*) > 1
        `);

        console.log("\n=== MULTIPLE ANALYSIS HISTORY ===");

        console.table(history.rows);

        const classifications = {};

        for (const row of results) {
            classifications[row.classification] =
                (classifications[row.classification] || 0) + 1;
        }

        console.log("\n=== CLASSIFICATION SUMMARY ===");

        console.table(classifications);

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

        console.log("\n=== AI CONSISTENCY AUDIT SUMMARY ===");

        console.table({

            total_evidence: evidence.rowCount,

            total_analysis: analyses.rowCount,

            analyzed_evidence:
                evidence.rows.filter(
                    row => analyzedIds.has(row.evidence_id)
                ).length,

            missing_analysis: missing.length,

            orphan_analysis:
                analyses.rows.filter(
                    row => !row.evidence_exists
                ).length,

            improved_screening:
                results.filter(
                    row => row.format === "IMPROVED_SCREENING"
                ).length,

            legacy_screening:
                results.filter(
                    row => row.format === "LEGACY_SCREENING"
                ).length,

            legacy_test:
                results.filter(
                    row => row.format === "LEGACY_TEST"
                ).length,

            consistent_screening:
                results.filter(
                    row =>
                        row.classification ===
                        "SCREENING_CONSISTENT"
                ).length,

            analysis_integrity_review:
                results.filter(
                    row =>
                        row.classification ===
                        "EVIDENCE_INTEGRITY_REVIEW"
                ).length,

            physical_evidence_verified:
                [...integrity.values()].filter(
                    value => value === "PASS"
                ).length,

            missing_analysis_eligible:
                missing.filter(
                    row => row.integrity === "PASS"
                ).length,

            missing_analysis_blocked:
                missing.filter(
                    row => row.integrity !== "PASS"
                ).length,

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
            results.some(
                row => row.classification !==
                    "SCREENING_CONSISTENT"
            ) ||
            missing.length > 0 ||
            initialBlock !== finalBlock ||
            initialNonce !== finalNonce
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
