const pool = require("../db");
const { analyzeEvidence, ScreeningError } = require("./forensicAIService");
const scope = `e.evidence_id=$1 AND ($2='admin' OR EXISTS
  (SELECT 1 FROM case_assignments c WHERE c.case_id=e.case_id AND c.user_id=$3))`;
const args = req => [req.params.id, req.user.role, req.user.user_id];
exports.list = async (req,res) => {
  try {
    const { rows } = await pool.query(`SELECT a.analysis_id,a.ai_result,a.engine_version,
      a.analysis_details->>'screening_mode' AS screening_mode,
      a.analysis_schema_version,a.analysis_trigger,a.analyzed_sha256,a.requested_by,
      a.recorded_at,a.analyzed_at::text AS legacy_time,
      a.analysis_details->'forensic_analysis'->'expert_rules' AS expert_rules,
      a.analysis_details->'forensic_analysis'->'metadata_assessment'->>'file_type_consistency' AS consistency,
      a.analysis_details->>'risk_level' AS risk,
      a.analysis_details->>'risk_score' AS score,
      a.analysis_details->'reasons' AS reasons
      FROM evidence e JOIN ai_analysis a USING(evidence_id)
      WHERE ${scope} ORDER BY a.analysis_id DESC`, args(req));
    res.set("Cache-Control","no-store").json(rows);
  } catch { res.status(500).json({error:"Cannot load analysis history"}); }
};
exports.repeat = async (req,res) => {
  try {
    const { rows } = await pool.query(`SELECT storage_path FROM evidence e WHERE ${scope}`,args(req));
    if (!rows[0]) return res.sendStatus(404);
    const result = await analyzeEvidence(req.params.id,rows[0].storage_path,
      "manual_reanalysis",req.user.user_id);
    res.status(201).json(result.saved);
  } catch (err) {
    if (err instanceof ScreeningError) return res.status(err.status).json({error:err.message});
    res.status(409).json({error:"Analysis unavailable. Refresh history before retrying."});
  }
};
