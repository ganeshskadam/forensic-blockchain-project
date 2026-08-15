const pool = require("../db");

// Create a new case
exports.createCase = async (req, res) => {
  const { case_number, title, description, created_by } = req.body;

  try {
    const result = await pool.query(
      `INSERT INTO cases
       (case_number, title, description, created_by)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [case_number, title, description, created_by]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("Create case error:", err);
    res.status(500).json({ error: err.message });
  }
};

// Get all cases
exports.getAllCases = async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM cases ORDER BY created_at DESC"
    );

    res.json(result.rows);
  } catch (err) {
    console.error("Get cases error:", err);
    res.status(500).json({ error: err.message });
  }
};

// Get one case by ID
exports.getCaseById = async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      "SELECT * FROM cases WHERE case_id = $1",
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Case not found" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error("Get case error:", err);
    res.status(500).json({ error: err.message });
  }
};
