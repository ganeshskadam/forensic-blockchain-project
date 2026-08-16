const pool = require("../db");
const { contract } = require("../blockchain");
const path = require("path");
const fs = require("fs");
const calculateSHA256 = require("../utils/hashFile");


// ============================================================
// Upload real evidence file
// ============================================================

exports.uploadEvidence = async (req, res) => {
  try {
    // Check uploaded file
    if (!req.file) {
      return res.status(400).json({
        error: "No evidence file uploaded"
      });
    }

    const {
      evidence_id,
      case_id,
      ai_result,
      ai_confidence
    } = req.body;

    // Always use authenticated user
    const uploaded_by = req.user.user_id;

    // Validate required fields
    if (!evidence_id || !case_id) {
      // Remove invalid uploaded file
      try {
        if (
          req.file.path &&
          fs.existsSync(req.file.path)
        ) {
          fs.unlinkSync(req.file.path);
        }
      } catch (cleanupError) {
        console.error(
          "Failed to clean up invalid upload:",
          cleanupError
        );
      }

      return res.status(400).json({
        error: "evidence_id and case_id are required"
      });
    }

    // Validate case_id
    const caseIdNumber = Number(case_id);

    if (
      !Number.isInteger(caseIdNumber) ||
      caseIdNumber <= 0
    ) {
      // Remove invalid uploaded file
      try {
        if (
          req.file.path &&
          fs.existsSync(req.file.path)
        ) {
          fs.unlinkSync(req.file.path);
        }
      } catch (cleanupError) {
        console.error(
          "Failed to clean up invalid upload:",
          cleanupError
        );
      }

      return res.status(400).json({
        error: "Invalid case_id"
      });
    }

    // Check duplicate evidence ID
    const existingEvidence = await pool.query(
      `SELECT evidence_id
       FROM evidence
       WHERE evidence_id = $1`,
      [evidence_id]
    );

    if (existingEvidence.rows.length > 0) {
      // Remove duplicate upload
      try {
        if (
          req.file.path &&
          fs.existsSync(req.file.path)
        ) {
          fs.unlinkSync(req.file.path);
        }
      } catch (cleanupError) {
        console.error(
          "Failed to clean up duplicate upload:",
          cleanupError
        );
      }

      return res.status(409).json({
        error: "Evidence ID already exists"
      });
    }

    // ========================================================
    // Calculate SHA-256 from the ACTUAL uploaded file
    // ========================================================

    console.log("Calculating SHA-256...");

    const sha256_hash =
      await calculateSHA256(req.file.path);

    console.log(
      "SHA-256:",
      sha256_hash
    );

    // ========================================================
    // Register REAL file hash on blockchain
    // ========================================================

    console.log(
      `Registering ${evidence_id} on blockchain...`
    );

    const tx = await contract.registerEvidence(
      evidence_id,
      sha256_hash,
      ai_result || "pending",
      Number(ai_confidence) || 0
    );

    console.log(
      "Blockchain transaction:",
      tx.hash
    );

    const receipt = await tx.wait();

    console.log(
      "Blockchain confirmed in block:",
      receipt.blockNumber
    );

    // ========================================================
    // Save metadata in PostgreSQL
    // ========================================================

    const result = await pool.query(
      `INSERT INTO evidence (
        evidence_id,
        case_id,
        file_name,
        file_type,
        file_size_bytes,
        sha256_hash,
        storage_path,
        uploaded_by,
        blockchain_tx_hash,
        contract_address
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING *`,
      [
        evidence_id,
        caseIdNumber,
        req.file.originalname,
        req.file.mimetype,
        req.file.size,
        sha256_hash,
        path.relative(
          process.cwd(),
          req.file.path
        ),
        uploaded_by,
        tx.hash,
        process.env.CONTRACT_ADDRESS
      ]
    );

    // ========================================================
    // Return complete result
    // ========================================================

    res.status(201).json({
      message:
        "Evidence file uploaded and registered successfully",

      file: {
        original_name:
          req.file.originalname,

        stored_name:
          req.file.filename,

        size_bytes:
          req.file.size,

        mime_type:
          req.file.mimetype
      },

      integrity: {
        sha256_hash
      },

      blockchain: {
        transaction_hash:
          tx.hash,

        block_number:
          receipt.blockNumber,

        contract_address:
          process.env.CONTRACT_ADDRESS
      },

      database:
        result.rows[0]
    });

  } catch (err) {
    console.error(
      "Upload evidence error:",
      err
    );

    // Cleanup uploaded file if request failed
    try {
      if (
        req.file &&
        req.file.path &&
        fs.existsSync(req.file.path)
      ) {
        fs.unlinkSync(req.file.path);

        console.log(
          "Cleaned up failed upload:",
          req.file.path
        );
      }
    } catch (cleanupError) {
      console.error(
        "Failed to clean up uploaded file:",
        cleanupError
      );
    }

    res.status(500).json({
      error: err.message
    });
  }
};


// ============================================================
// Create new evidence
// ============================================================

exports.createEvidence = async (req, res) => {
  const {
    evidence_id,
    case_id,
    file_name,
    file_type,
    file_size_bytes,
    sha256_hash,
    storage_path,
    ai_result,
    ai_confidence
  } = req.body;

  // Always use authenticated user.
  // Never trust uploaded_by from request body.
  const uploaded_by = req.user.user_id;

  // ==========================================================
  // Validate required fields
  // ==========================================================

  if (
    !evidence_id ||
    !case_id ||
    !file_name ||
    !sha256_hash
  ) {
    return res.status(400).json({
      error:
        "evidence_id, case_id, file_name and sha256_hash are required"
    });
  }

  // ==========================================================
  // Validate case_id
  // ==========================================================

  const caseIdNumber = Number(case_id);

  if (
    !Number.isInteger(caseIdNumber) ||
    caseIdNumber <= 0
  ) {
    return res.status(400).json({
      error: "Invalid case_id"
    });
  }

  // ==========================================================
  // Validate SHA-256 format
  // ==========================================================

  if (!/^[a-fA-F0-9]{64}$/.test(sha256_hash)) {
    return res.status(400).json({
      error:
        "sha256_hash must be a valid 64-character hexadecimal SHA-256 hash"
    });
  }

  try {
    // ========================================================
    // Check duplicate evidence ID
    // ========================================================

    const existingEvidence = await pool.query(
      `SELECT evidence_id
       FROM evidence
       WHERE evidence_id = $1`,
      [evidence_id]
    );

    if (existingEvidence.rows.length > 0) {
      return res.status(409).json({
        error: "Evidence ID already exists"
      });
    }

    // ========================================================
    // Register evidence on blockchain
    // ========================================================

    console.log(
      `Registering ${evidence_id} on blockchain...`
    );

    const tx = await contract.registerEvidence(
      evidence_id,
      sha256_hash,
      ai_result || "pending",
      Number(ai_confidence) || 0
    );

    console.log(
      "Blockchain transaction:",
      tx.hash
    );

    // ========================================================
    // Wait for blockchain confirmation
    // ========================================================

    const receipt = await tx.wait();

    console.log(
      "Blockchain confirmed in block:",
      receipt.blockNumber
    );

    // ========================================================
    // Save evidence metadata in PostgreSQL
    // ========================================================

    const result = await pool.query(
      `INSERT INTO evidence (
        evidence_id,
        case_id,
        file_name,
        file_type,
        file_size_bytes,
        sha256_hash,
        storage_path,
        uploaded_by,
        blockchain_tx_hash,
        contract_address
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING *`,
      [
        evidence_id,
        caseIdNumber,
        file_name,
        file_type,
        file_size_bytes,
        sha256_hash,
        storage_path,
        uploaded_by,
        tx.hash,
        process.env.CONTRACT_ADDRESS
      ]
    );

    // ========================================================
    // Return combined result
    // ========================================================

    res.status(201).json({
      message:
        "Evidence registered successfully",

      blockchain: {
        transaction_hash:
          tx.hash,

        block_number:
          receipt.blockNumber,

        contract_address:
          process.env.CONTRACT_ADDRESS
      },

      database:
        result.rows[0]
    });

  } catch (err) {
    console.error(
      "Create evidence error:",
      err
    );

    res.status(500).json({
      error: err.message
    });
  }
};


// ============================================================
// Get all evidence
// ============================================================
//
// Admin sees all evidence.
// Investigator sees only evidence from assigned cases.
// ============================================================

exports.getAllEvidence = async (req, res) => {
  try {
    let result;

    if (req.user.role === "admin") {
      result = await pool.query(
        `SELECT *
         FROM evidence
         ORDER BY uploaded_at DESC`
      );

    } else {
      result = await pool.query(
        `SELECT e.*
         FROM evidence e
         INNER JOIN case_assignments ca
           ON e.case_id = ca.case_id
         WHERE ca.user_id = $1
         ORDER BY e.uploaded_at DESC`,
        [req.user.user_id]
      );
    }

    res.json(result.rows);

  } catch (err) {
    console.error(
      "Get evidence error:",
      err
    );

    res.status(500).json({
      error: err.message
    });
  }
};


// ============================================================
// Get evidence by ID
// ============================================================

exports.getEvidenceById = async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `SELECT *
       FROM evidence
       WHERE evidence_id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "Evidence not found"
      });
    }

    res.json(result.rows[0]);

  } catch (err) {
    console.error(
      "Get evidence error:",
      err
    );

    res.status(500).json({
      error: err.message
    });
  }
};


// ============================================================
// Verify evidence integrity against actual stored file
// ============================================================

exports.verifyEvidence = async (req, res) => {
  const { id } = req.params;

  try {
    // ========================================================
    // Get evidence metadata from PostgreSQL
    // ========================================================

    const dbResult = await pool.query(
      `SELECT *
       FROM evidence
       WHERE evidence_id = $1`,
      [id]
    );

    if (dbResult.rows.length === 0) {
      return res.status(404).json({
        error:
          "Evidence not found in database"
      });
    }

    const evidenceRecord =
      dbResult.rows[0];

    // ========================================================
    // Get actual stored evidence file
    // ========================================================

    const filePath = path.resolve(
      process.cwd(),
      evidenceRecord.storage_path
    );

    // ========================================================
    // Calculate SHA-256 from actual file
    // ========================================================

    console.log(
      `Calculating SHA-256 for ${id}...`
    );

    const current_hash =
      await calculateSHA256(filePath);

    console.log(
      "Current file hash:",
      current_hash
    );

    // ========================================================
    // Compare actual file hash against blockchain
    // ========================================================

    const matches =
      await contract.verifyEvidence(
        id,
        current_hash
      );

    // ========================================================
    // Record verification attempt
    // ========================================================

    await pool.query(
      `INSERT INTO access_logs
       (evidence_id, accessed_by, action, ip_address)
       VALUES ($1, $2, $3, $4)`,
      [
        id,
        req.user
          ? req.user.user_id
          : null,
        "verify",
        req.ip
      ]
    );

    // ========================================================
    // Return verification result
    // ========================================================

    res.json({
      evidence_id: id,

      stored_hash:
        evidenceRecord.sha256_hash,

      current_file_hash:
        current_hash,

      integrity_verified:
        matches,

      status: matches
        ? "Evidence authentic - hash matches blockchain record"
        : "WARNING: Evidence may be tampered - hash mismatch detected",

      ai_result:
        evidenceRecord.ai_result || null
    });

  } catch (err) {
    console.error(
      "Verify evidence error:",
      err
    );

    res.status(500).json({
      error: err.message
    });
  }
};
