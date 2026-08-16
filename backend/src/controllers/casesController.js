const pool = require("../db");

// Create a new case - admin only
exports.createCase = async (req, res) => {
  const {
    case_number,
    title,
    description
  } = req.body;

  const created_by = req.user.user_id;

  // Validate required fields
  if (!case_number || !title) {
    return res.status(400).json({
      error: "case_number and title are required"
    });
  }

  try {
    // Check for duplicate case number
    const existingCase = await pool.query(
      `SELECT case_id
       FROM cases
       WHERE case_number = $1`,
      [case_number]
    );

    if (existingCase.rows.length > 0) {
      return res.status(409).json({
        error: "Case number already exists"
      });
    }

    // Create case
    const result = await pool.query(
      `INSERT INTO cases
       (case_number, title, description, created_by)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [
        case_number,
        title,
        description,
        created_by
      ]
    );

    res.status(201).json(result.rows[0]);

  } catch (err) {
    console.error("Create case error:", err);

    res.status(500).json({
      error: err.message
    });
  }
};


// Get all cases
// Admin sees all cases.
// Investigator sees only assigned cases.
exports.getAllCases = async (req, res) => {
  try {
    let result;

    if (req.user.role === "admin") {
      result = await pool.query(
        `SELECT *
         FROM cases
         ORDER BY created_at DESC`
      );
    } else {
      result = await pool.query(
        `SELECT c.*
         FROM cases c
         INNER JOIN case_assignments ca
           ON c.case_id = ca.case_id
         WHERE ca.user_id = $1
         ORDER BY c.created_at DESC`,
        [req.user.user_id]
      );
    }

    res.json(result.rows);

  } catch (err) {
    console.error("Get cases error:", err);

    res.status(500).json({
      error: err.message
    });
  }
};


// Get one case by ID
// Admin can view any case.
// Investigator must be assigned to the case.
exports.getCaseById = async (req, res) => {
  const { id } = req.params;

  // Convert and validate case ID
  const caseIdNumber = Number(id);

  if (!Number.isInteger(caseIdNumber) || caseIdNumber <= 0) {
    return res.status(400).json({
      error: "Invalid case_id"
    });
  }

  try {
    let result;

    // Admin can view any case
    if (req.user.role === "admin") {
      result = await pool.query(
        `SELECT *
         FROM cases
         WHERE case_id = $1`,
        [caseIdNumber]
      );

    // Investigator can view only assigned cases
    } else {
      result = await pool.query(
        `SELECT c.*
         FROM cases c
         INNER JOIN case_assignments ca
           ON c.case_id = ca.case_id
         WHERE c.case_id = $1
           AND ca.user_id = $2`,
        [
          caseIdNumber,
          req.user.user_id
        ]
      );
    }

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "Case not found or access denied"
      });
    }

    res.json(result.rows[0]);

  } catch (err) {
    console.error("Get case error:", err);

    res.status(500).json({
      error: err.message
    });
  }
};
