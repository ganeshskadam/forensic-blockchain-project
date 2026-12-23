const pool = require("../db");
function check(ok, status, message) {
  if (!ok) throw Object.assign(new Error(message), {http:status});
}
function id(value) {
  const n=Number(value);
  check(["string","number"].includes(typeof value) && /^[1-9][0-9]*$/.test(value) &&
    n<=2147483647,400,"Invalid identifier");
  return n;
}
function change(work) {
  return async (req,res)=>{
    if (req.user?.role!=="admin") return res.status(403).json({error:"Administrator required"});
    let client;
    try {
      client=await pool.connect();
      await client.query("BEGIN");
      const log=(action,target,caseId,details={})=>client.query(
        "INSERT INTO workspace_events(actor_id,action,target_id,case_id,details) VALUES($1,$2,$3,$4,$5)",
        [req.user.user_id,action,target,caseId,JSON.stringify(details)]);
      const result=await work(client,req,log);
      await client.query("COMMIT");
      return res.status(result.assignment ? 201 : 200).json(result);
    } catch(e) {
      if(client) await client.query("ROLLBACK").catch(()=>{});
      return res.status(e.http || 500).json({error:e.http?e.message:"Change failed. Refresh and check the current state."});
    } finally { client?.release(); }
  };
}
async function lockUser(db,user) {
  const {rows:[row]}=await db.query("SELECT role,disabled_at,session_version FROM users WHERE user_id=$1 FOR UPDATE",[user]);
  check(row,404,"User not found");
  check(["investigator","forensic_analyst","legal_staff"].includes(row.role),403,"Administrator accounts are protected");
  return row;
}
exports.account=change(async(db,req,log)=>{
  const user=id(req.params.id), active=req.body?.active;
  check(typeof active==="boolean",400,"Choose an account state");
  check(user!==req.user.user_id,403,"Cannot remove your own account");
  const row=await lockUser(db,user);
  check(Boolean(row.disabled_at)===active && row.session_version===req.body.version,409,"Account changed. Refresh first.");
  const removed=await db.query("DELETE FROM case_assignments WHERE user_id=$1 RETURNING *",[user]);
  await db.query("UPDATE users SET disabled_at=CASE WHEN $2::boolean THEN NULL ELSE now() END, session_version=session_version+1 WHERE user_id=$1",[user,active]);
  await log(active?"restored":"deactivated",user,null,{removed:removed.rows});
  return {active,removed:removed.rowCount};
});
exports.assign=change(async(db,req,log)=>{
  const user=id(req.body?.user_id), caseId=id(req.params.case_id);
  const row=await lockUser(db,user);
  check(!row.disabled_at,409,"Account is inactive");
  check((await db.query("SELECT 1 FROM cases WHERE case_id=$1",[caseId])).rowCount,404,"Case not found");
  const {rows:[assignment]}=await db.query(
    "INSERT INTO case_assignments(case_id,user_id,assigned_by) SELECT $1,$2,$3 WHERE NOT EXISTS (SELECT 1 FROM case_assignments WHERE case_id=$1 AND user_id=$2) RETURNING *",
    [caseId,user,req.user.user_id]);
  check(assignment,409,"Already assigned");
  await log("assigned",user,caseId,assignment);
  return {assignment};
});
exports.remove=change(async(db,req,log)=>{
  const caseId=id(req.params.case_id), assignment=id(req.params.assignment);
  const {rows:[row]}=await db.query("DELETE FROM case_assignments WHERE case_id=$1 AND assignment_id=$2 RETURNING *",[caseId,assignment]);
  check(row,404,"Assignment no longer exists");
  await log("unassigned",row.user_id,caseId,row);
  return {removed:true};
});
exports.status=change(async(db,req,log)=>{
  const caseId=id(req.params.id), {status,previous}=req.body||{};
  const states=["open","closed","archived"];
  check(states.includes(status)&&states.includes(previous)&&previous!==status,400,"Invalid status change");
  const result=await db.query("UPDATE cases SET status=$1 WHERE case_id=$2 AND status=$3",[status,caseId,previous]);
  check(result.rowCount,409,"Case changed. Refresh first.");
  await log("status changed",null,caseId,{previous,status});
  return {status};
});
exports.events=async(req,res)=>{
  try {
    const result=await pool.query(`SELECT w.event_id,w.occurred_at,w.action,a.email AS actor,t.email AS target,
      c.case_number,w.details->>'previous' AS previous,w.details->>'status' AS status,
      jsonb_array_length(w.details->'removed') AS revoked
      FROM workspace_events w JOIN users a ON a.user_id=w.actor_id
      LEFT JOIN users t ON t.user_id=w.target_id LEFT JOIN cases c ON c.case_id=w.case_id
      ORDER BY w.event_id DESC LIMIT 50`);
    res.json(result.rows);
  } catch {res.status(503).json({error:"History unavailable"});}
};

exports.signOut=change(async(db,req,log)=>{
  const target=id(req.params.id);
  check(target!==req.user.user_id,403,"Use your own sign-out control.");
  const row=await lockUser(db,target);
  check(!row.disabled_at&&Number.isInteger(req.body?.version)&&row.session_version===req.body.version,
    409,"Account changed. Refresh before signing out sessions.");
  await db.query("UPDATE users SET session_version=session_version+1 WHERE user_id=$1",[target]);
  await log("signed out all sessions",target,null);
  return {revoked:true};
});

exports.timeline=async(req,res)=>{
  res.set("Cache-Control","private, no-store");
  if(!["admin","investigator"].includes(req.user?.role))return res.sendStatus(403);
  try{
    const key=id(req.params.id);
    const result=await pool.query(`
      WITH allowed AS (
        SELECT c.case_id,c.created_at,c.created_by,u.role FROM cases c
        JOIN users u ON u.user_id=$2 AND u.disabled_at IS NULL AND u.session_version=$3
        WHERE c.case_id=$1 AND (u.role='admin' OR (u.role='investigator' AND EXISTS
          (SELECT 1 FROM case_assignments a WHERE a.case_id=c.case_id AND a.user_id=u.user_id)))
      ), files AS (
        SELECT e.evidence_id,e.uploaded_at,e.uploaded_by FROM evidence e JOIN allowed USING(case_id)
      ), events AS (
        SELECT created_at::timestamptz AS event_time,'Case' AS category,'Created' AS title,
          NULL::text AS evidence_id,created_by AS actor FROM allowed
        UNION ALL SELECT uploaded_at,'Evidence','Uploaded',evidence_id::text,uploaded_by FROM files
        UNION ALL SELECT h.performed_at,'Custody',h.action::text,h.evidence_id::text,h.performed_by
          FROM custody_history h JOIN files USING(evidence_id)
        UNION ALL SELECT coalesce(a.recorded_at,a.analyzed_at::timestamptz),'Screening',
          coalesce(a.ai_result::text,'Result recorded'),a.evidence_id::text,a.requested_by
          FROM ai_analysis a JOIN files USING(evidence_id)
        UNION ALL SELECT w.occurred_at,'Case',w.action || coalesce(' · '||(w.details->>'status'),''),
          NULL,w.actor_id FROM workspace_events w JOIN allowed c USING(case_id) WHERE c.role='admin'
      )
      SELECT * FROM events ORDER BY event_time DESC NULLS LAST,category,evidence_id,title LIMIT 201`,
      [key,req.user.user_id,req.user.session_version]);
    if(!result.rows.length)return res.sendStatus(404);
    return res.json({events:result.rows.slice(0,200),more:result.rows.length>200});
  }catch(e){res.status(e.http||503).json({error:"Case timeline unavailable."})}
};

exports.priority=change(async(db,req,log)=>{
  const key=id(req.params.id);
  const {priority,previous}=req.body||{};
  const valid=["normal","high","urgent"];
  check(valid.includes(priority)&&valid.includes(previous)&&priority!==previous,400,"Choose a different priority.");
  const result=await db.query("UPDATE cases SET review_priority=$1 WHERE case_id=$2 AND review_priority=$3",
    [priority,key,previous]);
  check(result.rowCount===1,409,"Case changed. Refresh and try again.");
  await log("priority changed",null,key,{previous,status:priority});
  return {priority};
});
