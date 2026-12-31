const registrationJournal = require("../services/registrationJournalService");
const { executeBlockchainTransaction } = require("../services/blockchainTransactionService");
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

    let evidenceId = null;
    let journalCreated = false;
    let journalAttempted = false;

    function cleanupFile() {

        try {

            if (
                req.file &&
                req.file.path &&
                fs.existsSync(req.file.path)
            ) {

                fs.unlinkSync(req.file.path);

                console.log(
                    "Cleaned up rejected upload:",
                    req.file.path
                );

            }

        } catch (error) {

            console.error(
                "Upload cleanup failed:",
                error.message
            );

        }

    }

    function rejectUpload(status, message) {

        cleanupFile();

        return res.status(status).json({
            error: message
        });

    }

    try {

        if (!req.file) {

            return res.status(400).json({
                error: "No evidence file uploaded"
            });

        }

        const rawId = req.body.evidence_id;

        evidenceId = typeof rawId === "string"
            ? rawId.replace(/^Evidence ID:\s*/i, "").trim()
            : "";

        const caseId = Number(req.body.case_id);

        const uploadedBy = req.user.user_id;

        if (
            !evidenceId ||
            Array.from(evidenceId).length > 50
        ) {

            return rejectUpload(
                400,
                "Evidence ID must contain 1 to 50 characters"
            );

        }

        if (
            !Number.isInteger(caseId) ||
            caseId <= 0 ||
            caseId > 2147483647
        ) {

            return rejectUpload(400, "Invalid case ID");

        }

        if (
            !req.file.originalname ||
            Array.from(req.file.originalname).length > 255
        ) {

            return rejectUpload(
                400,
                "Invalid evidence file name"
            );

        }

        const caseResult = await pool.query(
            "SELECT case_id FROM cases WHERE case_id = $1",
            [caseId]
        );

        if (!caseResult.rowCount) {

            return rejectUpload(404, "Case not found");

        }

        const userResult = await pool.query(
            "SELECT user_id FROM users WHERE user_id = $1",
            [uploadedBy]
        );

        if (!userResult.rowCount) {

            return rejectUpload(403, "Invalid uploader");

        }

        const sha256Hash = await calculateSHA256(
            req.file.path
        );

        if (!/^[a-fA-F0-9]{64}$/.test(sha256Hash)) {

            return rejectUpload(
                400,
                "Invalid calculated SHA-256 hash"
            );

        }

        const storagePath = path.relative(
            process.cwd(),
            req.file.path
        );

        journalAttempted = true;

        await registrationJournal.createPendingRegistration({

            evidence_id: evidenceId,
            case_id: caseId,
            uploaded_by: uploadedBy,
            file_name: req.file.originalname,
            file_type: req.file.mimetype,
            file_size_bytes: req.file.size,
            sha256_hash: sha256Hash,
            storage_path: storagePath,
            contract_address: process.env.CONTRACT_ADDRESS

        });

        journalCreated = true;

        console.log(
            "Pending registration saved:",
            evidenceId
        );

        const { tx, receipt } =
            await executeBlockchainTransaction(

                (nonce) => contract.registerEvidence(
                    evidenceId,
                    sha256Hash,
                    "pending",
                    0,
        { nonce }
      ),

                {

                    onSubmitted: async (transaction) => {

                        await registrationJournal.markSubmitted(
                            evidenceId,
                            transaction.hash
                        );

                    }

                }

            );

        await registrationJournal.markConfirmed(
            evidenceId,
            tx.hash,
            receipt.blockNumber
        );

        const evidence =
            await registrationJournal.finalizeRegistration(
                evidenceId
            );

        let aiAnalysis = null;

        try {

            aiAnalysis = await analyzeEvidence(
                evidenceId,
                path.resolve(req.file.path), "upload", uploadedBy
            );

        } catch (aiError) {

            console.error(
                "Forensic analysis failed:",
                aiError.message
            );

        }

        return res.status(201).json({

            message:
                "Evidence file uploaded and registered successfully",

            file: {
                original_name: req.file.originalname,
                stored_name: req.file.filename,
                size_bytes: req.file.size,
                mime_type: req.file.mimetype
            },

            integrity: {
                sha256_hash: sha256Hash
            },

            forensic_analysis: aiAnalysis,

            blockchain: {
                transaction_hash: tx.hash,
                block_number: receipt.blockNumber,
                contract_address: process.env.CONTRACT_ADDRESS
            },

            database: evidence

        });

    } catch (error) {

        console.error("Evidence upload error:", error);

        if (journalCreated) {

            try {

                if (error.blockchainTxHash) {

                    await pool.query(`
                        UPDATE evidence_registration_journal
                        SET blockchain_tx_hash =
                            COALESCE(blockchain_tx_hash, $2),
                            updated_at = NOW()
                        WHERE evidence_id = $1
                          AND registration_status <> 'completed'
                    `, [
                        evidenceId,
                        error.blockchainTxHash
                    ]);

                }

                await registrationJournal.markRecoveryRequired(
                    evidenceId,
                    error
                );

            } catch (journalError) {

                console.error(
                    "Recovery journal update failed:",
                    journalError.message
                );

            }

            console.log(
                "Evidence file preserved for recovery:",
                req.file?.path
            );

            return res.status(503).json({

                error:
                    "Registration requires recovery. Evidence file preserved. Do not upload the same ID again.",

                evidence_id: evidenceId,

                recovery_required: true

            });

        }

        if (error.statusCode === 409) {

            return rejectUpload(
                409,
                "Evidence ID already exists or has a pending registration"
            );

        }

        if (!journalAttempted) {

            cleanupFile();

        } else {

            console.error(
                "Journal outcome uncertain. File retained:",
                req.file?.path
            );

        }

        return res.status(500).json({
            error: "Evidence registration could not be completed"
        });

    }

};


// ============================================================
// Create new evidence
// ============================================================

exports.createEvidence = async (req, res) => {

    res.set("Allow", "GET");

    return res.status(405).json({

        error:
            "Direct metadata-only evidence registration is disabled.",

        reason:
            "Upload the actual evidence file for server-side SHA-256 calculation and forensic analysis.",

        upload_endpoint:
            "/api/evidence/upload",

        required_content_type:
            "multipart/form-data"

    });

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
    ORDER BY analyzed_at DESC NULLS LAST, analysis_id DESC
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
    ORDER BY analyzed_at DESC NULLS LAST, analysis_id DESC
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
             ORDER BY analyzed_at DESC NULLS LAST, analysis_id DESC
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

let filePath;
try {
  filePath = require("../utils/evidencePath").safeEvidencePath(evidenceRecord.storage_path);
} catch {
  return res.status(404).json({error:"Evidence file missing or unsafe"});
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
      current_hash === evidenceRecord.sha256_hash && await contract.verifyEvidence(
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
      ? "verify:integrity_match"
      : current_hash === evidenceRecord.sha256_hash ? "verify:chain_unmatched" : "verify:file_mismatch",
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
  file_matches_registration: current_hash === evidenceRecord.sha256_hash,
  chain_match: current_hash === evidenceRecord.sha256_hash ? Boolean(matches) : null,

  integrity_verified: matches,

  status:
    matches
      ? "Evidence integrity verified - hash matches blockchain record"
      : current_hash === evidenceRecord.sha256_hash
        ? "File matches registration. The local chain did not confirm it."
        : "File differs from registration. Blockchain check skipped.",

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
      ORDER BY l.accessed_at DESC, l.log_id DESC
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
      uploaded_at, case_id, file_type, file_size_bytes, uploaded_by, blockchain_tx_hash, contract_address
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
  let reportPath;
  try {
    const { id } = req.params;
    const { password } = req.body || {};

    // --------------------------------------------------------
    // Validate password
    // --------------------------------------------------------

    if (typeof password !== "string" || password.length < 8 || password.length > 256) {
      return res.status(400).json({
        error:
          "Report password must contain 8 to 256 characters"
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
      uploaded_at, case_id, file_type, file_size_bytes, uploaded_by, blockchain_tx_hash, contract_address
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

    reportPath =
      path.join(
        reportDirectory,
        `forensic-audit-${safeId}-${require("node:crypto").randomUUID()}.zip`
      );

    // --------------------------------------------------------
    // Create password-protected ZIP
    // --------------------------------------------------------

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

    const reportLines = [
      "LOCAL DEMO | Database replay can create new transaction times and receipts.",
      "Historic references belong to their original chain.",
      "Rule-based screening cannot establish authenticity.", ""
    ];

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

    reportLines.push("", "EVIDENCE RECORD",
      JSON.stringify({...evidence, storage_path: undefined}, null, 2),
      "", "CUSTODY HISTORY");
    const custody = await pool.query(
      "SELECT custody_id, action, performed_by, transferred_to, notes, blockchain_tx_hash, performed_at FROM custody_history WHERE evidence_id=$1 ORDER BY performed_at,custody_id",[id]);
    for(const row of custody.rows) reportLines.push(JSON.stringify(row));
    const provenancePath=path.resolve(__dirname,"../../../runtime/state/replay.json");
    if(fs.existsSync(provenancePath)){
      const replay=JSON.parse(fs.readFileSync(provenancePath,"utf8"));
      reportLines.push("", "RECONSTRUCTED EVENTS (LOCAL DEMO)",JSON.stringify(replay.records.filter(r=>r.evidence_id===id),null,2));
    }
    const history = await pool.query(
      `SELECT analysis_id, engine_version, analyzed_sha256, analysis_trigger,
       requested_by, recorded_at, ai_result, analysis_details->>'risk_level' AS risk, analysis_details
       FROM ai_analysis WHERE evidence_id=$1 ORDER BY analysis_id DESC`, [id]);
    reportLines.push("", "ANALYSIS HISTORY");
    for (const row of history.rows) {
      const rules = row.analysis_details?.forensic_analysis?.expert_rules;
      reportLines.push("#" + row.analysis_id + " | " + (row.engine_version || "Legacy"));
      if (rules) {
        if (rules.earlier_creation) reportLines.push("AI generation declared in history | Unverified");
        else if (rules.earlier_ai) reportLines.push("AI use declared in history | Unverified");
        if (rules.origin === "AI_GENERATION_METADATA_FOUND")
          reportLines.push("AI generation metadata found | Unverified");
        reportLines.push("Supplementary screening | " + rules.status);
      }
      reportLines.push("Structural screening | " + row.ai_result + " | Structural risk " + (row.risk ?? "unknown"),
        "Analyzed SHA-256 " + (row.analyzed_sha256 || "unrecorded"),
        "Trigger " + (row.analysis_trigger || "unknown") + " | User " +
        (row.requested_by ?? "unknown") + " | " + (row.recorded_at?.toISOString() || "legacy"), JSON.stringify(row.analysis_details));
    }
    const PDF = require("../../../runtime/node_modules/pdfkit");
    const doc = new PDF({size:"A4",margin:48});
    const font="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
    if(fs.existsSync(font)) doc.font(font);
    doc.fontSize(18).fillColor("#124859").text("Evidence review");
    doc.moveDown().fontSize(10).fillColor("#183242").text(reportLines.join("\n"),{lineGap:3});
    const chunks=[];
    doc.on("data", chunk=>chunks.push(chunk));
    const pdfReady=new Promise((resolve,reject)=>{doc.once("end",()=>resolve(Buffer.concat(chunks)));doc.once("error",reject)});
    doc.end();
    const pdf=await pdfReady;
    const txt=Buffer.from(reportLines.join("\n"));
    const hash=buf=>require("node:crypto").createHash("sha256").update(buf).digest("hex");
    const output=fs.createWriteStream(reportPath,{flags:"wx",mode:0o600});
    const done=require("node:stream/promises").pipeline(archive,output);
    const prefix=`forensic-audit-${safeId}`;
    archive.append(txt,{name:prefix+".txt"});
    archive.append(pdf,{name:prefix+".pdf"});
    archive.append(`${hash(txt)}  ${prefix}.txt\n${hash(pdf)}  ${prefix}.pdf\n`,{name:"SHA256SUMS"});
    await Promise.all([done,archive.finalize()]);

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

    if(reportPath) await fs.promises.unlink(reportPath).catch(()=>{});
    res.status(500).json({
      error:
        "Unable to generate protected audit report"
    });
  }
};
