const target = "2.11.0";
const valid = value => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
function classify(row) {
  const id = row.evidence_id, hash = row.sha256_hash, version = row.engine_version;
  let state = "pending";
  if (!valid(hash)) state = "invalid";
  else if (row.analyzed_sha256 != null && row.analyzed_sha256 !== hash) state = "conflict";
  else if (version === target) state = row.analyzed_sha256 === hash ? "current" : "conflict";
  else if (version != null) {
    const parts = version.split(".");
    const expected = target.split(".").map(Number);
    const i = parts.findIndex((v,i) => Number(v) !== expected[i]);
    if (!/^\d+\.\d+\.\d+$/.test(version) || i < 0 || Number(parts[i]) > expected[i]) state = "protected";
  }
  return {id,state};
}
const query = `SELECT e.evidence_id,e.sha256_hash,e.storage_path,a.engine_version,a.analyzed_sha256
 FROM evidence e LEFT JOIN LATERAL (
 SELECT engine_version,analyzed_sha256 FROM ai_analysis
 WHERE evidence_id=e.evidence_id ORDER BY analysis_id DESC LIMIT 1
 ) a ON true`;
function handlers(pool,getEngine) {
  let busy=false;
  async function plan(req,res) {
    if(req.user?.role!=="admin") return res.sendStatus(403);
    try {
      const {rows}=await pool.query(query+" ORDER BY e.evidence_id");
      res.set("Cache-Control","no-store").json({target,rows:rows.map(classify)});
    } catch { res.sendStatus(503); }
  }
  async function run(req,res) {
    if(req.user?.role!=="admin") return res.sendStatus(403);
    const id=req.body?.id;
    if(typeof id!=="string" || !id.trim() || req.body.target!==target) return res.sendStatus(400);
    if(busy) return res.status(429).json({error:"Another batch request is running."});
    const engine=getEngine();
    busy=true;
    try {
      const {rows}=await pool.query(query+" WHERE e.evidence_id=$1",[id]);
      if(!rows.length) return res.sendStatus(404);
      const item=classify(rows[0]);
      if(item.state!=="pending") return res.json(item);
      const {saved}=await engine.analyzeEvidence(id,rows[0].storage_path,
        "manual_reanalysis",req.user.user_id,true);
      if(saved.engine_version!==target) return res.sendStatus(409);
      res.json({id,state:saved.skipped?"current":"saved",analysis:saved.analysis_id});
    } catch(err) {
      if(err instanceof engine.ScreeningError) return res.status(err.status).json({error:err.message});
      res.sendStatus(503);
    } finally {busy=false;}
  }
  return {plan,run};
}
module.exports={classify,handlers,target};
