const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

const pool = require("../src/db");

const {
    provider,
    contract,
    wallet
} = require("../src/blockchain");

const BACKEND_ROOT = path.resolve(__dirname, "..");

const MODULES = [
    {
        name: "Historical Evidence Integrity",
        script: "auditHistoricalAwareIntegrity.js",
        reviewAllowed: true
    },
    {
        name: "Custody Integrity",
        script: "auditCustodyIntegrity.js",
        reviewAllowed: true
    },
    {
        name: "Evidence Registration Journal",
        script: "auditRegistrationJournal.js",
        reviewAllowed: false
    },
    {
        name: "Custody Transaction Journal",
        script: "auditCustodyJournal.js",
        reviewAllowed: false
    },
    {
        name: "AI Analysis Consistency",
        script: "auditAIConsistency.js",
        reviewAllowed: true
    },
    {
        name: "Evidence Recovery Inspection",
        script: "inspectRegistrationRecovery.js",
        reviewAllowed: false
    },
    {
        name: "Custody Recovery Inspection",
        script: "inspectCustodyRecovery.js",
        reviewAllowed: false
    }
];

async function snapshot() {

    const blockNumber = Number(BigInt(
        await provider.send("eth_blockNumber", [])
    ));

    const block = await provider.getBlock(blockNumber);

    if (!block) {
        throw new Error("Unable to read blockchain block");
    }

    const nonce = Number(BigInt(
        await provider.send(
            "eth_getTransactionCount",
            [await wallet.getAddress(), "pending"]
        )
    ));

    const network = await provider.getNetwork();

    const result = await pool.query(`
        SELECT
            (SELECT COUNT(*) FROM evidence)
                AS evidence,

            (SELECT COUNT(*) FROM custody_history)
                AS custody,

            (SELECT COUNT(*) FROM ai_analysis)
                AS ai_analysis,

            (SELECT COUNT(DISTINCT evidence_id)
             FROM ai_analysis)
                AS analyzed_evidence,

            (SELECT COUNT(*)
             FROM evidence_registration_journal)
                AS registration_journals,

            (SELECT COUNT(*)
             FROM evidence_registration_journal
             WHERE registration_status <> 'completed')
                AS incomplete_registrations,

            (SELECT COUNT(*)
             FROM custody_transaction_journal)
                AS custody_journals,

            (SELECT COUNT(*)
             FROM custody_transaction_journal
             WHERE transaction_status <> 'completed')
                AS incomplete_custody
    `);

    const evidence = await pool.query(`
        SELECT evidence_id
        FROM evidence
        ORDER BY evidence_id
    `);

    const blockchainEvidence = Number(
        await contract.getTotalEvidenceCount({
            blockTag: blockNumber
        })
    );

    let blockchainCustody = 0;

    for (const row of evidence.rows) {

        blockchainCustody += Number(
            await contract.getCustodyEventCount(
                row.evidence_id,
                { blockTag: blockNumber }
            )
        );

    }

    return {
        captured_at: new Date().toISOString(),
        chain_id: network.chainId.toString(),
        contract_address: await contract.getAddress(),
        block_number: blockNumber,
        block_hash: block.hash,
        pending_nonce: nonce,
        blockchain_evidence: blockchainEvidence,
        blockchain_custody: blockchainCustody,
        database: result.rows[0]
    };
}

function runModule(module) {

    return new Promise((resolve) => {

        const started = Date.now();

        let stdout = "";
        let stderr = "";
        let timedOut = false;
        let spawnError = null;

        const child = spawn(
            process.execPath,
            [path.join(__dirname, module.script)],
            {
                cwd: BACKEND_ROOT,
                env: {
                    ...process.env,
                    NO_COLOR: "1",
                    FORCE_COLOR: "0"
                }
            }
        );

        const timer = setTimeout(() => {
            timedOut = true;
            child.kill("SIGKILL");
        }, 15 * 60 * 1000);

        child.stdout.on("data", data => {
            stdout += data.toString();
        });

        child.stderr.on("data", data => {
            stderr += data.toString();
        });

        child.on("error", error => {
            spawnError = error.message;
        });

        child.on("close", (code, signal) => {

            clearTimeout(timer);

            const completed =
                /(?:Audit|Inspection) completed/i.test(stdout);

            let status;

            if (
                timedOut ||
                spawnError ||
                signal ||
                !completed ||
                stderr.trim()
            ) {
                status = "EXECUTION_ERROR";
            } else if (code === 0) {
                status = "PASS";
            } else if (
                (code === 1 && module.reviewAllowed) ||
                (code === 2 && ["auditRegistrationJournal.js", "auditCustodyJournal.js"].includes(module.script))
            ) {
                status = "REVIEW_REQUIRED";
            } else {
                status = "FAILED";
            }

            resolve({
                name: module.name,
                script: module.script,
                status,
                exit_code: code,
                signal,
                timed_out: timedOut,
                spawn_error: spawnError,
                duration_ms: Date.now() - started,
                stdout,
                stderr
            });

        });

    });

}

function sha256(content) {

    return crypto
        .createHash("sha256")
        .update(content)
        .digest("hex");

}

async function main() {

    try {

        console.log("\n=== MASTER FORENSIC AUDIT ===");

        console.log("Mode: READ ONLY");
        console.log("Running existing audit modules...");

        for (const module of MODULES) {

            const scriptPath = path.join(
                __dirname,
                module.script
            );

            if (!fs.existsSync(scriptPath)) {

                throw new Error(
                    "Missing audit script: " + module.script
                );

            }

        }

        const initial = await snapshot();

        console.log("\n=== INITIAL SYSTEM STATE ===");
        console.table(initial.database);

        const results = [];

        for (let i = 0; i < MODULES.length; i++) {

            const module = MODULES[i];

            console.log(
                "\n[" + (i + 1) + "/" +
                MODULES.length + "] " +
                module.name
            );

            const result = await runModule(module);

            results.push(result);

            console.log(
                "Result:",
                result.status
            );

            console.log(
                "Duration:",
                (result.duration_ms / 1000).toFixed(2),
                "seconds"
            );

            if (result.stderr.trim()) {
                console.error(result.stderr);
            }

        }

        const final = await snapshot();

        const systemChecks = {

            chain_id_unchanged:
                initial.chain_id === final.chain_id,

            contract_unchanged:
                initial.contract_address ===
                final.contract_address,

            block_number_unchanged:
                initial.block_number ===
                final.block_number,

            block_hash_unchanged:
                initial.block_hash === final.block_hash,

            nonce_unchanged:
                initial.pending_nonce ===
                final.pending_nonce,

            database_counts_unchanged:
                JSON.stringify(initial.database) ===
                JSON.stringify(final.database),

            blockchain_evidence_unchanged:
                initial.blockchain_evidence ===
                final.blockchain_evidence,

            blockchain_custody_unchanged:
                initial.blockchain_custody ===
                final.blockchain_custody,

            evidence_counts_match:
                Number(final.database.evidence) ===
                final.blockchain_evidence,

            custody_counts_match:
                Number(final.database.custody) ===
                final.blockchain_custody,

            no_incomplete_registrations:
                Number(
                    final.database.incomplete_registrations
                ) === 0,

            no_incomplete_custody:
                Number(
                    final.database.incomplete_custody
                ) === 0
        };

        const summary = {

            modules_executed: results.length,

            passed: results.filter(
                r => r.status === "PASS"
            ).length,

            review_required: results.filter(
                r => r.status === "REVIEW_REQUIRED"
            ).length,

            failed: results.filter(
                r => r.status === "FAILED"
            ).length,

            execution_errors: results.filter(
                r => r.status === "EXECUTION_ERROR"
            ).length,

            system_checks_passed:
                Object.values(systemChecks)
                    .filter(Boolean).length,

            system_checks_total:
                Object.keys(systemChecks).length
        };

        let overallStatus = "PASS";

        if (
            summary.failed > 0 ||
            summary.execution_errors > 0 ||
            summary.system_checks_passed !==
                summary.system_checks_total
        ) {

            overallStatus = "FAILED";

        } else if (summary.review_required > 0) {

            overallStatus = "REVIEW_REQUIRED";

        }

        const reportId =
            "FORENSIC-AUDIT-" +
            new Date().toISOString()
                .replace(/[:.]/g, "-") +
            "-" + crypto.randomBytes(4).toString("hex");

        const report = {

            report_id: reportId,

            generated_at: new Date().toISOString(),

            report_version: "1.0",

            project:
                "Blockchain-Based Digital Forensic Evidence Management",

            mode: "READ ONLY",

            overall_status: overallStatus,

            summary,

            initial_state: initial,

            final_state: final,

            system_checks: systemChecks,

            modules: results,

            limitations: [
                "Historical blockchain receipts may be unavailable.",
                "Historical custody timestamps may differ after replay.",
                "AI screening is not proof of authenticity.",
                "Audit checks are not AI detection accuracy.",
                "Database count equality does not prove every row remained unchanged.",
                "Modules use separate database snapshots.",
                "A review status requires examination of the individual module output.",
                "Report hashes detect changes only when independently preserved."
            ]

        };

        const outputRoot = path.join(
            BACKEND_ROOT,
            "audit-reports"
        );

        fs.mkdirSync(outputRoot, {
            recursive: true,
            mode: 0o700
        });

        const reportDirectory = path.join(
            outputRoot,
            reportId
        );

        fs.mkdirSync(reportDirectory, {
            mode: 0o700
        });

        const jsonContent =
            JSON.stringify(report, null, 2) + "\n";

        const textContent = [

            "MASTER FORENSIC INTEGRITY AUDIT",
            "================================",
            "",
            "Report ID: " + reportId,
            "Generated: " + report.generated_at,
            "Overall status: " + overallStatus,
            "Mode: READ ONLY",
            "",
            "SUMMARY",
            JSON.stringify(summary, null, 2),
            "",
            "SYSTEM CHECKS",
            JSON.stringify(systemChecks, null, 2),
            "",
            "INITIAL STATE",
            JSON.stringify(initial, null, 2),
            "",
            "FINAL STATE",
            JSON.stringify(final, null, 2),
            "",
            ...results.flatMap(result => [
                "=".repeat(70),
                result.name,
                "Status: " + result.status,
                "Exit code: " + result.exit_code,
                "Duration: " + result.duration_ms + " ms",
                "",
                result.stdout,
                result.stderr,
                ""
            ]),
            "LIMITATIONS",
            ...report.limitations.map(
                item => "- " + item
            )
        ].join("\n");

        fs.writeFileSync(
            path.join(reportDirectory, "report.json"),
            jsonContent,
            { mode: 0o600, flag: "wx" }
        );

        fs.writeFileSync(
            path.join(reportDirectory, "report.txt"),
            textContent,
            { mode: 0o600, flag: "wx" }
        );

        const manifest = [

            sha256(jsonContent) + "  report.json",

            sha256(textContent) + "  report.txt"

        ].join("\n") + "\n";

        fs.writeFileSync(
            path.join(reportDirectory, "SHA256SUMS"),
            manifest,
            { mode: 0o600, flag: "wx" }
        );

        console.log("\n=== MODULE RESULTS ===");

        console.table(results.map(result => ({
            module: result.name,
            status: result.status,
            exit_code: result.exit_code,
            duration_seconds:
                (result.duration_ms / 1000).toFixed(2)
        })));

        console.log("\n=== SYSTEM PRESERVATION ===");
        console.table(systemChecks);

        console.log("\n=== MASTER AUDIT SUMMARY ===");
        console.table(summary);

        console.log(
            "\nOverall status:",
            overallStatus
        );

        console.log(
            "\nReport directory:",
            reportDirectory
        );

        console.log("\nGenerated files:");
        console.log("  report.json");
        console.log("  report.txt");
        console.log("  SHA256SUMS");

        console.log(
            "\nAudit completed."
        );

        if (overallStatus === "FAILED") {
            process.exitCode = 1;
        } else if (
            overallStatus === "REVIEW_REQUIRED"
        ) {
            process.exitCode = 2;
        }

    } catch (error) {

        console.error(
            "Master audit failed:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        await pool.end();
        provider.destroy();

    }

}

main();
