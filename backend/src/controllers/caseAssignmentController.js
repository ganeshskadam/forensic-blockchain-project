const pool = require("../db");
exports.getCaseAssignments = async (req, res) => {
  const { case_id } = req.params;
  const caseIdNumber = Number(case_id);

  // Validate case ID
  if (!Number.isInteger(caseIdNumber) || caseIdNumber <= 0) {
    return res.status(400).json({
      error: "Invalid case_id"
    });
  }

  try {
    const result = await pool.query(
      `SELECT
         ca.assignment_id,
         ca.case_id,
         ca.user_id,
         u.role, u.full_name,
         u.email,
         ca.assigned_by,
         ca.assigned_at
       FROM case_assignments ca
       JOIN users u
         ON ca.user_id = u.user_id
       WHERE ca.case_id = $1
       ORDER BY ca.assigned_at ASC`,
      [caseIdNumber]
    );

    res.json({
      case_id: caseIdNumber,
      total_assignments: result.rows.length,
      assignments: result.rows
    });

  } catch (err) {
    console.error("Get case assignments error:", err);

    res.status(500).json({
      error: err.message
    });
  }
};
