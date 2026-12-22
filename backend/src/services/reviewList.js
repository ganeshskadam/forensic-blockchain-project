const custodyReferences = require("./custodyReferences");
const db = require("../db");

// Limit the review desk to assigned evidence and a custody timeline.
// Do not expose storage paths, private notes or user contact information.
module.exports = async function reviewList(req, res) {
  try {
    const { rows } = await db.query(`
      SELECT e.case_id, e.evidence_id, e.file_name, e.sha256_hash,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', h.custody_id, 'action', h.action,
            'at', h.performed_at, 'transaction', h.blockchain_tx_hash
          ) ORDER BY h.custody_id)
          FROM custody_history h WHERE h.evidence_id=e.evidence_id
        ), '[]'::json) AS custody
      FROM evidence e
      WHERE EXISTS (SELECT 1 FROM case_assignments a
                    WHERE a.case_id=e.case_id AND a.user_id=$1)
      ORDER BY e.case_id, e.evidence_id`, [req.user.user_id]);
    await custodyReferences(rows);
    res.set("Cache-Control", "no-store").json(rows);
  } catch {
    res.status(500).json({error:"Unable to load assigned evidence"});
  }
};
