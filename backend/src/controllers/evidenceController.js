const pool = require("../db");
const { contract } = require("../blockchain");
const path = require("path");
const fs = require("fs");
const archiver = require("archiver");
const zipEncrypted = require("archiver-zip-encrypted");

archiver.registerFormat(
  "zip-encrypted",
  zipEncrypted
);
const calculateSHA256 = require("../utils/hashFile");
const {
  analyzeEvidence
} = require("../services/forensicAIService");

// ============================================================
// Upload real evidence file
// ============================================================

exports.uploadEvidence = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: "No evidence file uploaded"
      });
    }

    let {
  evidence_id,
  case_id,
  ai_result,
  ai_confidence
} = req.body;

if (typeof evidence_id === "string") {
  evidence_id = evidence_id.trim();

  evidence_id = evidence_id.replace(
    /^Evidence ID:\s*/i,
    ""
  );
}
    // Always use authenticated user
    const uploaded_by = req.user.user_id;

    // Validate required fields
    if (!evidence_id || !case_id) {
      try {
        if (req.file.path && fs.existsSync(req.file.path)) {
          fs.unlinkSync(req.file.path);
          console.log("Cleaned up invalid upload:", req.file.path);
        }
      } catch (cleanupError) {
        console.error("Failed to clean up invalid upload:", cleanupError);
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
      try {
        if (req.file.path && fs.existsSync(req.file.path)) {
          fs.unlinkSync(req.file.path);
          console.log("Cleaned up invalid upload:", req.file.path);
        }
      } catch (cleanupError) {
        console.error("Failed to clean up invalid upload:", cleanupError);
      }

      return res.status(400).json({
        error: "Invalid case_id"
      });
    }

    // Validate SHA-256 only after calculating it
    console.log("Calculating SHA-256...");

    const sha256_hash =
      await calculateSHA256(req.file.path);

    console.log(
      "SHA-256:",
      sha256_hash
    );

    // Check duplicate evidence ID before blockchain registration
    const existingEvidence = await pool.query(
      `SELECT evidence_id
       FROM evidence
       WHERE evidence_id = $1`,
      [evidence_id]
    );

    if (existingEvidence.rows.length > 0) {
      try {
        if (req.file.path && fs.existsSync(req.file.path)) {
          fs.unlinkSync(req.file.path);
          console.log("Cleaned up duplicate upload:", req.file.path);
        }
      } catch (cleanupError) {
        console.error("Failed to clean up duplicate upload:", cleanupError);
      }

      return res.status(409).json({
        error: "Evidence ID already exists"
      });
    }

    // Register real file hash on blockchain
    console.log(
      `Registering ${evidence_id} on blockchain...`
    );

    const tx =
      await contract.registerEvidence(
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

    // Save metadata in PostgreSQL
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

    // Run forensic AI analysis
    let aiAnalysis = null;

    try {
      console.log(
        `Starting forensic AI analysis for ${evidence_id}...`
      );

      aiAnalysis = await analyzeEvidence(
        evidence_id,
	path.resolve(req.file.path)
      );

      console.log(
        `Forensic AI analysis completed for ${evidence_id}`
      );

    } catch (aiError) {
      // AI failure must not invalidate the evidence upload.
      console.error(
        "Forensic AI analysis failed:",
        aiError.message
      );
    }

// Return complete result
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

  forensic_analysis: aiAnalysis,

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

    // Remove uploaded file if processing fails.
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
  const uploaded_by =
    req.user.user_id;

  // Validate required fields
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

  // Validate case_id
  const caseIdNumber =
    Number(case_id);

  if (
    !Number.isInteger(caseIdNumber) ||
    caseIdNumber <= 0
  ) {
    return res.status(400).json({
      error: "Invalid case_id"
    });
  }

  // Validate SHA-256 format
  if (
    !/^[a-fA-F0-9]{64}$/.test(
      sha256_hash
    )
  ) {
    return res.status(400).json({
      error:
        "sha256_hash must be a valid 64-character hexadecimal SHA-256 hash"
    });
  }

  try {
    // Check duplicate evidence ID
    // BEFORE blockchain registration
    const existingEvidence =
      await pool.query(
        `SELECT evidence_id
         FROM evidence
         WHERE evidence_id = $1`,
        [evidence_id]
      );

    if (
      existingEvidence.rows.length > 0
    ) {
      return res.status(409).json({
        error:
          "Evidence ID already exists"
      });
    }

    // Register evidence on blockchain
    console.log(
      `Registering ${evidence_id} on blockchain...`
    );

    const tx =
      await contract.registerEvidence(
        evidence_id,
        sha256_hash,
        ai_result || "pending",
        Number(ai_confidence) || 0
      );

    console.log(
      "Blockchain transaction:",
      tx.hash
    );

    // Wait for blockchain confirmation
    const receipt =
      await tx.wait();

    console.log(
      "Blockchain confirmed in block:",
      receipt.blockNumber
    );

    // Save evidence metadata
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

    // Return combined result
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
// Admin sees all evidence.
// Investigator sees only evidence from assigned cases.
// ============================================================

exports.getAllEvidence = async (
  req,
  res
) => {
  try {
    let result;

    if (
      req.user.role === "admin"
    ) {
result = await pool.query(`
  SELECT
    e.*,
    a.ai_result,
    a.confidence_score AS ai_confidence,
    a.model_used AS ai_model,
    a.analysis_details AS ai_details,
    a.analyzed_at AS ai_analyzed_at
  FROM evidence e
  LEFT JOIN LATERAL (
    SELECT
      ai_result,
      confidence_score,
      model_used,
      analysis_details,
      analyzed_at
    FROM ai_analysis
    WHERE evidence_id = e.evidence_id
    ORDER BY analyzed_at DESC, analysis_id DESC
    LIMIT 1
  ) a ON true
  ORDER BY e.uploaded_at DESC
`);
      
    } else {

result = await pool.query(
  `
  SELECT
    e.*,
    a.ai_result,
    a.confidence_score AS ai_confidence,
    a.model_used AS ai_model,
    a.analysis_details AS ai_details,
    a.analyzed_at AS ai_analyzed_at
  FROM evidence e
  INNER JOIN case_assignments ca
    ON e.case_id = ca.case_id
  LEFT JOIN LATERAL (
    SELECT
      ai_result,
      confidence_score,
      model_used,
      analysis_details,
      analyzed_at
    FROM ai_analysis
    WHERE evidence_id = e.evidence_id
    ORDER BY analyzed_at DESC, analysis_id DESC
    LIMIT 1
  ) a ON true
  WHERE ca.user_id = $1
  ORDER BY e.uploaded_at DESC
  `,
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

exports.getEvidenceById = async (
  req,
  res
) => {
  const { id } =
    req.params;

  try {
    const result =
      await pool.query(
        `SELECT *
         FROM evidence
         WHERE evidence_id = $1`,
        [id]
      );

    if (
      result.rows.length === 0
    ) {
      return res.status(404).json({
        error:
          "Evidence not found"
      });
    }

    res.json(
      result.rows[0]
    );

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
// Verify evidence integrity
// against the actual stored file
// ============================================================

exports.verifyEvidence = async (
  req,
  res
) => {
  const { id } =
    req.params;

  try {
   
      // ========================================================
      // Get evidence metadata from PostgreSQL
      // ========================================================

      const dbResult =
        await pool.query(
          `SELECT
             e.*,
             a.ai_result,
             a.confidence_score AS ai_confidence,
             a.model_used AS ai_model,
             a.analyzed_at AS ai_analyzed_at,
             a.analysis_details AS ai_details
           FROM evidence e
           LEFT JOIN LATERAL (
             SELECT
               ai_result,
               confidence_score,
               model_used,
               analyzed_at,
               analysis_details
             FROM ai_analysis
             WHERE evidence_id = e.evidence_id
             ORDER BY analyzed_at DESC, analysis_id DESC
             LIMIT 1
           ) a ON true
           WHERE e.evidence_id = $1`,
          [id]
        );

      if (
        dbResult.rows.length === 0
      ) {
        return res.status(404).json({
          error:
            "Evidence not found in database"
        });
      }

      const evidenceRecord =
        dbResult.rows[0];

      // ========================================================
      // Validate storage path
      // ========================================================

const evidenceDirectory =
  path.resolve(
    __dirname,
    "../../uploads/evidence"
  );

const storedPath =
  evidenceRecord.storage_path;

const filePath =
  path.isAbsolute(storedPath)
    ? path.resolve(storedPath)
    : path.resolve(
        __dirname,
        "../../",
        storedPath
      );
    // Prevent path traversal outside
    // the evidence directory.
    if (
      filePath !== evidenceDirectory &&
      !filePath.startsWith(
        `${evidenceDirectory}${path.sep}`
      )
    ) {
      return res.status(400).json({
        error:
          "Invalid evidence storage path"
      });
    }

    // ========================================================
    // Check whether actual file exists
    // ========================================================

    if (
      !fs.existsSync(filePath)
    ) {
      return res.status(404).json({
        error:
          "Evidence file not found"
      });
    }

    // ========================================================
    // Calculate SHA-256 from actual file
    // ========================================================

    console.log(
      `Calculating SHA-256 for ${id}...`
    );

    const current_hash =
      await calculateSHA256(
        filePath
      );

    console.log(
      "Current file hash:",
      current_hash
    );

    // ========================================================
    // Compare actual file hash
    // against blockchain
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
    matches
      ? "verify:authentic"
      : "verify:tampered",
    req.ip
  ]
);
    // ========================================================
    // Return verification result
    // ========================================================
res.json({
  evidence_id: id,

  stored_hash: evidenceRecord.sha256_hash,

  current_file_hash: current_hash,

  integrity_verified: matches,

  status:
    matches
      ? "Evidence authentic - hash matches blockchain record"
      : "WARNING: Evidence may be tampered - hash mismatch detected",

  ai_analysis: {
    result: evidenceRecord.ai_result || null,
    confidence: evidenceRecord.ai_confidence || 0,
    model: evidenceRecord.ai_model || null,
    analyzed_at: evidenceRecord.ai_analyzed_at || null,
    details: evidenceRecord.ai_details || null
  }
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
// ============================================================
// Evidence audit trail
// ============================================================

exports.getEvidenceAudit = async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `
      SELECT
        l.log_id,
        l.evidence_id,
        l.action,
        l.ip_address,
        l.accessed_at,
        u.full_name,
        u.email,
        u.role
      FROM access_logs l
      LEFT JOIN users u
        ON u.user_id = l.accessed_by
      WHERE l.evidence_id = $1
      ORDER BY l.accessed_at DESC
      `,
      [id]
    );

    res.json({
      evidence_id: id,
      audit_trail: result.rows,
    });
  } catch (err) {
    console.error("Evidence audit error:", err);

    res.status(500).json({
      error: "Unable to load evidence audit trail",
    });
  }


};
// ============================================================
// MASTER AUDIT TRAIL
// Admin-only complete evidence audit
// ============================================================

exports.getMasterAudit = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        l.log_id,
        l.evidence_id,
        u.full_name,
        u.email,
        u.role,
        l.action,
        l.ip_address,
        l.accessed_at
      FROM access_logs l
      LEFT JOIN users u
        ON u.user_id = l.accessed_by
      ORDER BY l.accessed_at DESC
    `);

    res.json({
      total: result.rows.length,
      audit_trail: result.rows
    });

  } catch (err) {
    console.error(
      "Master audit error:",
      err
    );

    res.status(500).json({
      error: "Unable to load master audit trail"
    });
  }
};

// ========================================================
// Export complete audit data for one evidence item
// ========================================================

exports.getEvidenceAuditReport = async (req, res) => {
  try {
    const { id } = req.params;

    
const evidenceResult = await pool.query(
  `
    SELECT
      evidence_id,
      file_name,
      sha256_hash,
      uploaded_at
    FROM evidence
    WHERE evidence_id = $1
    LIMIT 1
  `,
  [id]
);

    if (evidenceResult.rows.length === 0) {
      return res.status(404).json({
        error: "Evidence not found"
      });
    }

    const evidence = evidenceResult.rows[0];

    const auditResult = await pool.query(
      `
      SELECT
        l.log_id,
        l.evidence_id,
        l.action,
        l.ip_address,
        l.accessed_at,
        u.full_name,
        u.email
      FROM access_logs l
      LEFT JOIN users u
        ON u.user_id = l.accessed_by
      WHERE l.evidence_id = $1
      ORDER BY l.accessed_at ASC
      `,
      [id]
    );

res.json({
  evidence: {
    evidence_id: evidence.evidence_id,
    filename: evidence.file_name,
    sha256: evidence.sha256_hash,
    uploaded_at: evidence.uploaded_at
  },
  audit_trail: auditResult.rows
});

  } catch (err) {
    console.error(
      "Evidence audit report error:",
      err
    );

    res.status(500).json({
      error: err.message
    });
  }
};


// ============================================================
// Generate password-protected forensic audit report
// ============================================================

exports.downloadEvidenceAuditReport = async (req, res) => {
  try {
    const { id } = req.params;
    const { password } = req.body;

    // --------------------------------------------------------
    // Validate password
    // --------------------------------------------------------

    if (!password || password.length < 6) {
      return res.status(400).json({
        error:
          "Report password must contain at least 6 characters"
      });
    }

    // --------------------------------------------------------
    // Get evidence
    // --------------------------------------------------------


const evidenceResult = await pool.query(
  `
    SELECT
      evidence_id,
      file_name,
      storage_path,
      sha256_hash,
      uploaded_at
    FROM evidence
    WHERE evidence_id = $1
    LIMIT 1
  `,
  [id]
);

    if (evidenceResult.rows.length === 0) {
      return res.status(404).json({
        error: "Evidence not found"
      });
    }

    const evidence =
      evidenceResult.rows[0];

    // --------------------------------------------------------
    // Get complete audit history
    // --------------------------------------------------------

    const auditResult = await pool.query(
      `
      SELECT
        l.log_id,
        l.evidence_id,
        l.action,
        l.ip_address,
        l.accessed_at,
        u.full_name,
        u.email
      FROM access_logs l
      LEFT JOIN users u
        ON u.user_id = l.accessed_by
      WHERE l.evidence_id = $1
      ORDER BY l.accessed_at ASC
      `,
      [id]
    );

    // --------------------------------------------------------
    // Create temporary report directory
    // --------------------------------------------------------

    const reportDirectory =
      path.resolve(
        __dirname,
        "../../tmp/audit-reports"
      );

    if (!fs.existsSync(reportDirectory)) {
      fs.mkdirSync(
        reportDirectory,
        { recursive: true }
      );
    }

    const safeId =
      id.replace(/[^a-zA-Z0-9_-]/g, "_");

    const reportPath =
      path.join(
        reportDirectory,
        `forensic-audit-${safeId}-${Date.now()}.zip`
      );

    // --------------------------------------------------------
    // Create password-protected ZIP
    // --------------------------------------------------------

    const output =
      fs.createWriteStream(reportPath);

    const archive =
      archiver.create("zip-encrypted", {
        zlib: {
          level: 9
        },
        encryptionMethod: "aes256",
        password
      });

    archive.on("error", (err) => {
      console.error(
        "Audit archive error:",
        err
      );
    });

    const reportLines = [];

    reportLines.push(
      "FORENSIC AUDIT REPORT"
    );

    reportLines.push(
      "====================="
    );

    reportLines.push("");

    reportLines.push(
      `Evidence ID: ${evidence.evidence_id}`
    );


reportLines.push(
  `File: ${evidence.file_name || "Unknown"}`
);

reportLines.push(
  `SHA-256: ${evidence.sha256_hash || "Unknown"}`
);

reportLines.push(
  `Uploaded: ${evidence.uploaded_at || "Unknown"}`
);

    reportLines.push("");

    reportLines.push(
      "COMPLETE AUDIT TRAIL"
    );

    reportLines.push(
      "===================="
    );

    reportLines.push("");

    for (
      const entry of auditResult.rows
    ) {

      reportLines.push(
        `Audit #${entry.log_id}`
      );

      reportLines.push(
        `Evidence: ${entry.evidence_id}`
      );

      reportLines.push(
        `Action: ${entry.action}`
      );

      reportLines.push(
        `User: ${
          entry.full_name || "Unknown"
        }`
      );

      reportLines.push(
        `Email: ${
          entry.email || "Unknown"
        }`
      );

      reportLines.push(
        `IP Address: ${
          entry.ip_address || "Unknown"
        }`
      );

      reportLines.push(
        `Timestamp: ${
          new Date(
            entry.accessed_at
          ).toISOString()
        }`
      );

      reportLines.push(
        "--------------------------------"
      );
    }

    // --------------------------------------------------------
    // Add report to encrypted archive
    // --------------------------------------------------------

    archive.pipe(output);

    archive.append(
      reportLines.join("\n"),
      {
        name:
          `forensic-audit-${safeId}.txt`
      }
    );

    await archive.finalize();

    // --------------------------------------------------------
    // Wait until ZIP is completely written
    // --------------------------------------------------------

    await new Promise(
      (resolve, reject) => {

        output.on(
          "close",
          resolve
        );

        output.on(
          "error",
          reject
        );
      }
    );

    // --------------------------------------------------------
    // Record DOWNLOAD event
    // --------------------------------------------------------

    await pool.query(
      `
      INSERT INTO access_logs
      (
        evidence_id,
        accessed_by,
        action,
        ip_address
      )
      VALUES ($1, $2, $3, $4)
      `,
      [
        id,
        req.user
          ? req.user.user_id
          : null,
        "audit_report_download",
        req.ip
      ]
    );

    // --------------------------------------------------------
    // Send encrypted report
    // --------------------------------------------------------

    res.download(
      reportPath,
      `forensic-audit-${safeId}.zip`,
      async (err) => {

        if (err) {
          console.error(
            "Audit report download error:",
            err
          );
        }

        // Remove temporary ZIP
        try {
          if (
            fs.existsSync(
              reportPath
            )
          ) {
            fs.unlinkSync(
              reportPath
            );
          }
        } catch (cleanupError) {
          console.error(
            "Report cleanup error:",
            cleanupError
          );
        }
      }
    );

  } catch (err) {

    console.error(
      "Protected audit report error:",
      err
    );

    res.status(500).json({
      error:
        "Unable to generate protected audit report"
    });
  }
};


