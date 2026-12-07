const pool = require("../db");
const fs = require("fs");

function cleanupUploadedFile(req) {
  if (req.file && req.file.path) {
    try {
      if (fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);

        console.log(
          "Cleaned up unauthorized upload:",
          req.file.path
        );
      }
    } catch (err) {
      console.error(
        "Failed to clean up uploaded file:",
        err
      );
    }
  }
}

// Check whether the authenticated user can access a case
exports.requireCaseAccess = async (req, res, next) => {
  try {
    // Admins can access every case
    if (req.user.role === "admin") {
      return next();
    }

    // Resolve evidence routes using the authoritative database record.
    const evidenceId =
      req.params.evidence_id || req.params.id;

    let caseId;

    if (evidenceId) {

      const evidenceResult = await pool.query(
        `SELECT case_id
         FROM evidence
         WHERE evidence_id = $1`,
        [evidenceId]
      );

      if (evidenceResult.rowCount !== 1) {

        cleanupUploadedFile(req);

        return res.status(404).json({
          error: "Evidence not found"
        });

      }

      caseId = evidenceResult.rows[0].case_id;

    } else {

      caseId =
        req.params.case_id ||
        (req.body && req.body.case_id);

    }

    // Case ID could not be determined
    if (!caseId) {
      cleanupUploadedFile(req);

      return res.status(400).json({
        error: "Case ID could not be determined"
      });
    }

    // Validate case ID before sending it to PostgreSQL
    const caseIdNumber = Number(caseId);

    if (
      !Number.isInteger(caseIdNumber) ||
      caseIdNumber <= 0 ||
      caseIdNumber > 2147483647
    ) {
      cleanupUploadedFile(req);

      return res.status(400).json({
        error: "Invalid case_id"
      });
    }

    // Check whether this investigator is assigned to the case
    const assignment = await pool.query(
      `SELECT assignment_id
       FROM case_assignments
       WHERE case_id = $1
         AND user_id = $2`,
      [
        caseIdNumber,
        req.user.user_id
      ]
    );

    if (assignment.rows.length === 0) {
      cleanupUploadedFile(req);

      return res.status(403).json({
        error:
          "Access denied. You are not assigned to this case."
      });
    }

    // Store normalized case ID for controllers
    req.case_id = caseIdNumber;

    next();

  } catch (err) {
    console.error("Case access error:", err);

    cleanupUploadedFile(req);

    res.status(500).json({
      error: err.message
    });
  }
};
