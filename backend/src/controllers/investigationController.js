const pool = require("../db");
const { provider, contract } = require("../blockchain");
const { ethers } = require("ethers");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

// Get complete forensic investigation report
exports.getInvestigationReport = async (req, res) => {
  const { evidence_id } = req.params;
  const accessed_by = req.user.user_id;

  try {
    // 1. Get evidence details from PostgreSQL
    const evidenceResult = await pool.query(
      `SELECT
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
       FROM evidence
       WHERE evidence_id = $1`,
      [evidence_id]
    );

    if (evidenceResult.rows.length === 0) {
      return res.status(404).json({
        error: "Evidence not found"
      });
    }

    const evidence = evidenceResult.rows[0];
// Connect to the blockchain contract that originally registered this evidence
const evidenceContract = new ethers.Contract(
  evidence.contract_address || await contract.getAddress(),
  contract.interface,
  provider
);
       // 1B. Calculate hash of the actual physical evidence file
    let currentFileHash = null;
    let physicalFileExists = false;
    try {
      const filePath = require("../utils/evidencePath").safeEvidencePath(evidence.storage_path);
      currentFileHash = await require("../utils/hashFile")(filePath);
      physicalFileExists = true;
    } catch { /* Missing or unsafe evidence remains a finding. */ }

    const fileHashMatchesDatabase =
      physicalFileExists &&
      currentFileHash === evidence.sha256_hash;

    // 2. Get custody history from PostgreSQL
    const custodyResult = await pool.query(
      `SELECT
         ch.custody_id,
         ch.evidence_id,
         ch.action,
         ch.performed_by,
         u1.full_name AS performed_by_name,
         ch.transferred_to,
         u2.full_name AS transferred_to_name,
         ch.notes,
         ch.blockchain_tx_hash,
         ch.performed_at
       FROM custody_history ch
       LEFT JOIN users u1
         ON ch.performed_by = u1.user_id
       LEFT JOIN users u2
         ON ch.transferred_to = u2.user_id
       WHERE ch.evidence_id = $1
       ORDER BY ch.performed_at ASC, ch.custody_id ASC`,
      [evidence_id]
    );

    const custodyHistory = custodyResult.rows;

    // 3. Verify evidence hash against blockchain
    const blockchainCode =
      evidence.contract_address ? await provider.getCode(evidence.contract_address) : "0x";

    const blockchainAvailable =
      blockchainCode !== "0x";

    let blockchainHash = null;
    let evidenceHashMatches = null;

    // 4. Verify custody history against blockchain
    let blockchainEventCount = 0;
    const custodyVerification = [];
    let custodyVerified = false;

    if (blockchainAvailable) {
      const blockchainEvidence =
        await evidenceContract.getEvidence(evidence_id);

      blockchainHash =
        blockchainEvidence.sha256Hash;

      evidenceHashMatches =
        evidence.sha256_hash === blockchainHash;

      const blockchainCustodyCount =
        await evidenceContract.getCustodyEventCount(
          evidence_id
        );

      blockchainEventCount =
        Number(blockchainCustodyCount);

      for (let i = 0; i < custodyHistory.length; i++) {
        const dbEvent = custodyHistory[i];

        const blockchainEvent =
          await evidenceContract.getCustodyEvent(
            evidence_id,
            i
          );

        const eventData = [
          evidence_id,
          dbEvent.action,
          dbEvent.performed_by,
          dbEvent.transferred_to || "",
          dbEvent.notes || ""
        ].join("|");

        const calculatedHash =
          crypto
            .createHash("sha256")
            .update(eventData)
            .digest("hex");

        const blockchainEventHash =
          blockchainEvent.eventHash
            .replace(/^0x/, "")
            .toLowerCase();

        const hashMatches =
          calculatedHash.toLowerCase() ===
          blockchainEventHash;

        const actionMatches =
          dbEvent.action ===
          blockchainEvent.action;

        custodyVerification.push({
          custody_id: dbEvent.custody_id,
          action: dbEvent.action,
          blockchain_action:
            blockchainEvent.action,
          hash_database: calculatedHash,
          hash_blockchain:
            blockchainEventHash,
          hash_matches: hashMatches,
          action_matches: actionMatches,
          verified:
            hashMatches && actionMatches
        });
      }

      custodyVerified =
        custodyHistory.length ===
          blockchainEventCount &&
        custodyVerification.every(
          event => event.verified
        );
    }
    // 5. Get audit/access history
    const accessResult = await pool.query(
      `SELECT
         al.log_id,
         al.action,
         al.ip_address,
         al.accessed_at,
         al.accessed_by,
         u.full_name AS accessed_by_name
       FROM access_logs al
       LEFT JOIN users u
         ON al.accessed_by = u.user_id
       WHERE al.evidence_id = $1
       ORDER BY al.accessed_at DESC
       LIMIT 50`,
      [evidence_id]
    );

    // 6. Record this report access
    await pool.query(
      `INSERT INTO access_logs
       (evidence_id, accessed_by, action, ip_address)
       VALUES ($1, $2, $3, $4)`,
      [
        evidence_id,
        accessed_by,
        "investigation_report",
        req.ip
      ]
    );

    // 7. Overall integrity
const overallIntegrity =
  blockchainAvailable &&
  evidenceHashMatches === true &&
  fileHashMatchesDatabase === true &&
  custodyVerified === true;
    // 8. Return complete investigation report
    res.json({
      report: {
        evidence_id,
        generated_at:
          new Date().toISOString(),
        generated_by: accessed_by
      },

      evidence: {
        evidence_id:
          evidence.evidence_id,
        case_id:
          evidence.case_id,
        file_name:
          evidence.file_name,
        file_type:
          evidence.file_type,
        file_size_bytes:
          evidence.file_size_bytes,
        sha256_hash:
          evidence.sha256_hash,
        storage_path:
          evidence.storage_path,
        uploaded_by:
          evidence.uploaded_by,
        uploaded_at:
          evidence.uploaded_at
      },

      blockchain: {
        contract_address:
          evidence.contract_address,
        registration_transaction:
          evidence.blockchain_tx_hash,
        registered_hash:
          blockchainHash,
        evidence_hash_matches:
          evidenceHashMatches
      },
      file_integrity: {
        physical_file_exists:
          physicalFileExists,
        current_file_hash:
          currentFileHash,
        database_hash:
          evidence.sha256_hash,
        hash_matches_database:
          fileHashMatchesDatabase,
        status:
          fileHashMatchesDatabase
            ? "Physical file matches database hash"
            : "WARNING - Physical file hash mismatch"
      },

      custody: {
        database_event_count:
          custodyHistory.length,
        blockchain_event_count:
          blockchainEventCount,
        custody_verified:
          custodyVerified,
        events:
          custodyHistory,
        verification:
          custodyVerification
      },

      audit_log: {
        total_records:
          accessResult.rows.length,
        records:
          accessResult.rows
      },
      integrity: {
        evidence_integrity:
          evidenceHashMatches,
        physical_file_integrity:
          fileHashMatchesDatabase,
        custody_integrity:
          custodyVerified,
        overall_integrity:
          overallIntegrity,
        status:
          overallIntegrity
            ? "AUTHENTIC - Physical file, evidence hash, blockchain and chain of custody verified"
            : "WARNING - Evidence integrity mismatch detected"
      }

    });

  } catch (err) {
    console.error(
      "Investigation report error:",
      err
    );

    res.status(500).json({
      error: err.message
    });
  }
};
