const { executeBlockchainTransaction } = require("../services/blockchainTransactionService");
const pool = require("../db");
const { contract } = require("../blockchain");
const crypto = require("crypto");

async function syncBlockchain() {
  console.log("======================================");
  console.log(" Blockchain Evidence Synchronization");
  console.log("======================================");

  let registered = 0;
  let alreadyExists = 0;
  let custodyRegistered = 0;
  let custodyAlreadyExists = 0;
  let failed = 0;

  try {
    const evidenceResult = await pool.query(`
      SELECT
        e.evidence_id,
        e.sha256_hash,
        COALESCE(a.ai_result, 'pending') AS ai_result,
        COALESCE(a.confidence_score, 0) AS confidence_score
      FROM evidence e
      LEFT JOIN LATERAL (
        SELECT ai_result, confidence_score
        FROM ai_analysis
        WHERE evidence_id = e.evidence_id
        ORDER BY analyzed_at DESC NULLS LAST, analysis_id DESC
        LIMIT 1
      ) a ON true
      ORDER BY e.uploaded_at ASC
    `);

    console.log(`Database evidence records: ${evidenceResult.rows.length}`);

    for (const evidence of evidenceResult.rows) {
      const evidenceId = evidence.evidence_id;
      const aiResult = evidence.ai_result || "pending";
      const aiConfidence = Math.max(
        0,
        Math.min(100, Number(evidence.confidence_score || 0))
      );

      console.log(`Checking evidence: ${evidenceId}`);

      try {
        let exists = false;

        try {
          const stored = await contract.getEvidence(evidenceId);
          if (stored[0] !== evidence.sha256_hash) throw Error("Evidence hash differs");
          exists = true;
        } catch (error) {
          if (!String(error.message).includes("Evidence not found")) {
            throw error;
          }
        }

        if (exists) {
          console.log("  Already on blockchain.");
          alreadyExists++;
        } else {
          if (process.env.INIT_REPLICA !== "yes") throw Error("Missing evidence");
          console.log("  Missing from blockchain. Registering...");

          const { tx, receipt } = await executeBlockchainTransaction(
      (nonce) => contract.registerEvidence(
            evidenceId,
            evidence.sha256_hash,
            aiResult,
            Math.round(aiConfidence),
        { nonce }
      )
    );

          console.log(`  Transaction: ${tx.hash}`);

          console.log(`  Confirmed in block: ${receipt.blockNumber}`);
          registered++;
        }
      } catch (error) {
        failed++;
        console.error(
          `  Evidence sync FAILED: ${error.shortMessage || error.message}`
        );
      }
    }

    console.log("");
    console.log("======================================");
    console.log(" Custody Synchronization");
    console.log("======================================");

    const custodyResult = await pool.query(`
      SELECT
        custody_id,
        evidence_id,
        action,
        performed_by,
        transferred_to,
        notes,
        blockchain_tx_hash,
        performed_at
      FROM custody_history
      ORDER BY evidence_id ASC, performed_at ASC, custody_id ASC
    `);

    console.log(
      `Database custody records: ${custodyResult.rows.length}`
    );

    /*
     * PostgreSQL is the source of truth for the application data.
     *
     * After a Hardhat restart the blockchain may be completely empty.
     * In that case we recreate the custody events in the exact same
     * chronological order stored in PostgreSQL.
     *
     * If a blockchain event already exists, we verify it instead of
     * blindly creating another event.
     */

    const evidenceCustodyCache = new Map();

    for (const dbEvent of custodyResult.rows) {
      const evidenceId = dbEvent.evidence_id;

      try {
        // Evidence must exist before custody can be registered.
        await contract.getEvidence(evidenceId);

        /*
         * Build the same deterministic hash used by custodyController.js.
         */
        const eventData = [
          evidenceId,
          dbEvent.action,
          dbEvent.performed_by,
          dbEvent.transferred_to || "",
          dbEvent.notes || ""
        ].join("|");

        const eventHash = crypto
          .createHash("sha256")
          .update(eventData)
          .digest("hex")
          .toLowerCase();

        /*
         * Determine this database event's chronological index for
         * this evidence item.
         */
        if (!evidenceCustodyCache.has(evidenceId)) {
          const rows = await pool.query(
            `
              SELECT
                custody_id
              FROM custody_history
              WHERE evidence_id = $1
              ORDER BY performed_at ASC, custody_id ASC
            `,
            [evidenceId]
          );

          evidenceCustodyCache.set(
            evidenceId,
            rows.rows.map(row => Number(row.custody_id))
          );
        }

        const custodyIds =
          evidenceCustodyCache.get(evidenceId);

        const dbIndex =
          custodyIds.indexOf(Number(dbEvent.custody_id));

        if (dbIndex < 0) {
          throw new Error(
            `Could not determine custody index for custody ${dbEvent.custody_id}`
          );
        }

        const blockchainCount = Number(
          await contract.getCustodyEventCount(evidenceId)
        );

        /*
         * CASE 1:
         * The blockchain already contains this event index.
         * Verify it; never overwrite it.
         */
        if (dbIndex < blockchainCount) {
          const blockchainEvent =
            await contract.getCustodyEvent(
              evidenceId,
              dbIndex
            );

          const blockchainAction =
            blockchainEvent.action.toString();

          const blockchainHash =
            blockchainEvent.eventHash
              .toString()
              .replace(/^0x/, "")
              .toLowerCase();

          const actionMatches =
            blockchainAction === dbEvent.action;

          const hashMatches =
            blockchainHash === eventHash;

          if (actionMatches && hashMatches) {
            console.log(
              `Custody ${dbEvent.custody_id}: already synchronized.`
            );

            custodyAlreadyExists++;
            continue;
          }

          /*
           * Existing blockchain data differs from PostgreSQL.
           * This must NOT be silently overwritten.
           */
          console.error(
            `Custody ${dbEvent.custody_id}: INTEGRITY MISMATCH`
          );

          console.error(
            `  Database action:     ${dbEvent.action}`
          );

          console.error(
            `  Blockchain action:  ${blockchainAction}`
          );

          console.error(
            `  Database hash:       ${eventHash}`
          );

          console.error(
            `  Blockchain hash:     ${blockchainHash}`
          );

          console.error(
            `  WARNING: Blockchain record was NOT modified.`
          );

          failed++;
          continue;
        }

        /*
         * CASE 2:
         * This event is missing from blockchain.
         *
         * We only register it when the blockchain has exactly the
         * preceding events. This prevents creating events out of order.
         */
        if (dbIndex !== blockchainCount) {
          console.error(
            `Custody ${dbEvent.custody_id}: ORDER MISMATCH`
          );

          console.error(
            `  Database index:      ${dbIndex}`
          );

          console.error(
            `  Blockchain count:   ${blockchainCount}`
          );

          console.error(
            `  Event was NOT registered.`
          );

          failed++;
          continue;
        }

        console.log(
          `Custody ${dbEvent.custody_id}: missing from blockchain. Registering...`
        );

        if (process.env.INIT_REPLICA !== "yes") throw Error("Missing custody event");
        const { tx, receipt } = await executeBlockchainTransaction(
      (nonce) => contract.registerCustodyEvent(
          evidenceId,
          dbEvent.action,
          "0x" + eventHash,
        { nonce }
      )
    );

        console.log(
          `  Transaction: ${tx.hash}`
        );



        console.log(
          `  Confirmed in block: ${receipt.blockNumber}`
        );

        custodyRegistered++;

      } catch (error) {
        failed++;

        console.error(
          `Custody ${dbEvent.custody_id} FAILED: ${
            error.shortMessage || error.message
          }`
        );
      }
    }

    console.log("");
    console.log("======================================");
    console.log(" Synchronization Complete");
    console.log("======================================");
    console.log(`Evidence registered:       ${registered}`);
    console.log(`Evidence already exists:   ${alreadyExists}`);
    console.log(`Custody registered:        ${custodyRegistered}`);
    console.log(`Custody already exists:    ${custodyAlreadyExists}`);
    console.log(`Failed:                    ${failed}`);

    for (const { evidence_id: id } of evidenceResult.rows) {
      const expected = evidenceCustodyCache.get(id)?.length ?? 0;
      if (Number(await contract.getCustodyEventCount(id)) !== expected) {
        console.error("Custody count differs", id);
        process.exitCode = 1;
      }
    }
    if (failed) process.exitCode = 1;
    const totalEvidence = await contract.getTotalEvidenceCount();
    if (Number(totalEvidence) !== evidenceResult.rows.length) process.exitCode = 1;
    console.log(
      `Blockchain evidence total: ${totalEvidence.toString()}`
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
