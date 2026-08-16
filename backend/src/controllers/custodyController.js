const pool = require("../db");

// Add a chain-of-custody event
exports.addCustodyEvent = async (req, res) => {
  const { evidence_id } = req.params;
  const { action, transferred_to, notes, blockchain_tx_hash } = req.body;

  // Get the authenticated user from JWT
  const performed_by = req.user.user_id;

  try {
    // Check that evidence exists
    const evidence = await pool.query(
      "SELECT evidence_id FROM evidence WHERE evidence_id = $1",
      [evidence_id]
    );

    if (evidence.rows.length === 0) {
      return res.status(404).json({
        error: "Evidence not found"
      });
    }

    // Action is required
const allowedActions = [
  "collected",
  "registered",
  "transferred",
  "received",
  "examined",
  "archived"
];
if (!action) {
  return res.status(400).json({
    error: "action is required"
  });
}

if (!allowedActions.includes(action)) {
  return res.status(400).json({
    error: "Invalid custody action",
    allowed_actions: allowedActions
  });
}

if (action === "transferred" && !transferred_to) {
  return res.status(400).json({
    error: "transferred_to is required for transferred action"
  });
}
    // If transferred_to is provided, verify that user exists
    if (transferred_to) {
      const user = await pool.query(
        "SELECT user_id FROM users WHERE user_id = $1",
        [transferred_to]
      );

      if (user.rows.length === 0) {
        return res.status(400).json({
          error: "Transferred-to user not found"
        });
      }
    }

    // Record custody event
    const result = await pool.query(
      `INSERT INTO custody_history
       (
         evidence_id,
         action,
         performed_by,
         transferred_to,
         notes,
         blockchain_tx_hash
       )
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        evidence_id,
        action,
        performed_by,
        transferred_to || null,
        notes || null,
        blockchain_tx_hash || null
      ]
    );

    res.status(201).json({
      message: "Chain-of-custody event recorded successfully",
      custody: result.rows[0]
    });

  } catch (err) {
    console.error("Add custody event error:", err);

    res.status(500).json({
      error: err.message
    });
  }
};


// Get complete chain-of-custody history
exports.getCustodyHistory = async (req, res) => {
  const { evidence_id } = req.params;

  try {
    // Check evidence exists
    const evidence = await pool.query(
      "SELECT evidence_id FROM evidence WHERE evidence_id = $1",
      [evidence_id]
    );

    if (evidence.rows.length === 0) {
      return res.status(404).json({
        error: "Evidence not found"
      });
    }

    const result = await pool.query(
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

    res.json({
      evidence_id,
      total_events: result.rows.length,
      custody_history: result.rows
    });

  } catch (err) {
    console.error("Get custody history error:", err);

    res.status(500).json({
      error: err.message
    });
  }
};
