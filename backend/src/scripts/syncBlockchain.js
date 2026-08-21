const pool = require("../db");
const { contract, wallet } = require("../blockchain");

async function syncBlockchain() {
  console.log("======================================");
  console.log(" Blockchain Evidence Synchronization");
  console.log("======================================");

  let registered = 0;
  let alreadyExists = 0;
  let failed = 0;

  try {
    const result = await pool.query(`
      SELECT
        e.evidence_id,
        e.sha256_hash,
        COALESCE(a.ai_result, 'pending') AS ai_result,
        COALESCE(a.confidence_score, 0) AS confidence_score
      FROM evidence e
      LEFT JOIN LATERAL (
        SELECT
          ai_result,
          confidence_score
        FROM ai_analysis
        WHERE evidence_id = e.evidence_id
        ORDER BY analyzed_at DESC, analysis_id DESC
        LIMIT 1
      ) a ON true
      ORDER BY e.uploaded_at ASC
    `);

    console.log(`Database evidence records: ${result.rows.length}`);
    console.log("");

    for (const evidence of result.rows) {
      const evidenceId = evidence.evidence_id;
      const sha256Hash = evidence.sha256_hash;
      const aiResult = evidence.ai_result || "pending";

      const aiConfidence = Math.max(
        0,
        Math.min(
          100,
          Number(evidence.confidence_score || 0)
        )
      );

      console.log(`Checking: ${evidenceId}`);

      try {
        // Check whether this evidence already exists
        let exists = false;

        try {
          await contract.getEvidence(evidenceId);
          exists = true;
        } catch (error) {
          if (
            !error.message.includes("Evidence not found")
          ) {
            throw error;
          }
        }

        if (exists) {
          console.log("  Already on blockchain.");
          alreadyExists++;
          continue;
        }

        console.log("  Missing from blockchain.");
        console.log("  Registering...");

        const tx = await contract.registerEvidence(
          evidenceId,
          sha256Hash,
          aiResult,
          Math.round(aiConfidence)
        );

        console.log(`  Transaction: ${tx.hash}`);

        const receipt = await tx.wait();

        console.log(
          `  Confirmed in block: ${receipt.blockNumber}`
        );

        registered++;
      } catch (error) {
        failed++;

        console.error(
          `  FAILED: ${error.shortMessage || error.message}`
        );
      }

      console.log("");
    }

    console.log("======================================");
    console.log(" Synchronization Complete");
    console.log("======================================");
    console.log(`Registered:     ${registered}`);
    console.log(`Already exists: ${alreadyExists}`);
    console.log(`Failed:         ${failed}`);

    const total = await contract.getTotalEvidenceCount();

    console.log(
      `Blockchain total: ${total.toString()}`
    );
  } catch (error) {
    console.error("Synchronization error:");
    console.error(error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

syncBlockchain();
