const {createHash}=require("node:crypto");
const fields="evidence_id,case_id,file_name,sha256_hash,storage_path,file_size_bytes,blockchain_tx_hash,contract_address,uploaded_at";
const events="event_id::text AS revision,action,reason,actor,occurred_at,fingerprint";
function describe(row,history){
  const token=createHash("sha256").update(JSON.stringify(fields.split(",").map(k=>row[k]))).digest("hex");
  const current=history[0];
  return {id:row.evidence_id,caseId:row.case_id,token,revision:current?.revision||"0",
    acknowledged:current?.action==="acknowledge" && current.fingerprint===token,
    history:history.map(({fingerprint,...entry})=>({...entry,sameRecord:fingerprint===token}))};
}
function authorize(req,res){
  res.set("Cache-Control","private, no-store");
  if(req.user?.role==="admin" && Number.isSafeInteger(req.user.user_id))return true;
  res.sendStatus(403);
  return false;
}
async function list(req,res){
  if(!authorize(req,res))return;
  try{
    const db=require("../db");
    res.json(await reviews(db));
  }catch{res.sendStatus(503)}
}
async function reviews(db){
    const {rows}=await db.query(`SELECT ${fields} FROM evidence
      WHERE COALESCE(sha256_hash,'') !~ '^[a-fA-F0-9]{64}$' ORDER BY evidence_id`);
    const history=await db.query(`SELECT evidence_id,${events} FROM legacy_review_events ORDER BY event_id DESC`);
    return rows.map(r=>describe(r,history.rows.filter(h=>h.evidence_id===r.evidence_id)));
}
function validate(body){
  const {id,action,reason,token,revision}=body||{};
  return typeof id==="string" && id.length>0 && id.length<=50 && !id.includes("\0") &&
    ["acknowledge","reopen"].includes(action) && typeof reason==="string" &&
    [...reason.trim()].length>=10 && reason.length<=500 && !reason.includes("\0") &&
    typeof token==="string" && /^[a-f0-9]{64}$/.test(token) &&
    typeof revision==="string" && /^\d{1,19}$/.test(revision);
}
async function save(db,user,body){
  const client=await db.connect();
  try{
    await client.query("BEGIN");
    const actor=await client.query("SELECT user_id FROM users WHERE user_id=$1 AND role='admin' AND disabled_at IS NULL AND session_version=$2 FOR SHARE",[user.user_id,user.session_version]);
    if(!actor.rows.length)throw Error("denied");
    const {rows}=await client.query(`SELECT ${fields} FROM evidence WHERE evidence_id=$1 FOR UPDATE`,[body.id]);
    if(!rows.length || /^[a-fA-F0-9]{64}$/.test(rows[0].sha256_hash||""))throw Error("stale");
    const history=await client.query(`SELECT ${events} FROM legacy_review_events WHERE evidence_id=$1 ORDER BY event_id DESC LIMIT 1`,[body.id]);
    const item=describe(rows[0],history.rows);
    if(body.revision!==item.revision || body.token!==item.token ||
       body.action!==(item.acknowledged?"reopen":"acknowledge"))throw Error("stale");
    await client.query(`INSERT INTO legacy_review_events
      (evidence_id,fingerprint,previous_id,action,reason,actor) VALUES ($1,$2,$3,$4,$5,$6)`,
      [item.id,item.token,item.revision,body.action,body.reason.trim(),user.user_id]);
    await client.query("COMMIT");
  }catch(e){
    await client.query("ROLLBACK");
    throw e;
  }finally{client.release()}
}
async function record(req,res){
  if(!authorize(req,res))return;
  if(!validate(req.body))return res.sendStatus(400);
  try{
    await save(require("../db"),req.user,req.body);
    res.sendStatus(201);
  }catch(e){res.sendStatus(e.message==="denied"?403:e.message==="stale"||e.code==="23505"?409:503)}
}
module.exports={reviews,list,record,validate,describe,save};
