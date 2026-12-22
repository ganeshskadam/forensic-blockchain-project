const pool = require("../db");

// Assign a case to an investigator
exports.assignCase = async (req, res) => {
  const { case_id } = req.params;
  const caseIdNumber = Number(case_id);

  // Validate case ID
  if (!Number.isInteger(caseIdNumber) || caseIdNumber <= 0) {
    return res.status(400).json({
      error: "Invalid case_id"
    });
  }

  const { user_id } = req.body;
  const assigned_by = req.user.user_id;

  // Validate required fields
  if (!user_id) {
    return res.status(400).json({
      error: "user_id is required"
    });
  }

  try {
    // 1. Check that the case exists
    const caseResult = await pool.query(
      `SELECT case_id, case_number, title
       FROM cases
       WHERE case_id = $1`,
      [caseIdNumber]
    );

    if (caseResult.rows.length === 0) {
      return res.status(404).json({
        error: "Case not found"
      });
    }

    // 2. Check that the target user exists
    // and is an investigator
    const userResult = await pool.query(
      `SELECT user_id, full_name, email, role
       FROM users
       WHERE user_id = $1`,
      [user_id]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        error: "User not found"
      });
    }

    const user = userResult.rows[0];

    if (!["investigator","forensic_analyst","legal_staff"].includes(user.role)) {
      return res.status(400).json({
        error: "Select an investigator, analyst or legal reviewer"
      });
    }

    // 3. Prevent duplicate assignment
    const existing = await pool.query(
      `SELECT assignment_id
       FROM case_assignments
       WHERE case_id = $1
         AND user_id = $2`,
      [caseIdNumber, user_id]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({
        error: "Case is already assigned to this user"
      });
    }

    // 4. Create assignment
    const result = await pool.query(
      `INSERT INTO case_assignments
       (case_id, user_id, assigned_by)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [caseIdNumber, user_id, assigned_by]
    );

    // 5. Return assignment information
    res.status(201).json({
      message: "Case assigned successfully",
      assignment: result.rows[0],
      case: caseResult.rows[0],
      investigator: {
        user_id: user.user_id,
        full_name: user.full_name,
        email: user.email
      }
    });

  } catch (err) {
    console.error("Assign case error:", err);

    res.status(500).json({
      error: err.message
    });
  }
};


// Get investigators assigned to a case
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
