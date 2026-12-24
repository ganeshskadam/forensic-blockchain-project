const pool = require("../db");
const bcrypt = require("bcrypt");
const crypto = require("node:crypto");
const {execFile} = require("node:child_process");
const path = require("node:path");

// Restart invalidates outstanding codes. This demo runs a single API process.
const key = crypto.randomBytes(32);
function mac(pair,setup,code) {
  return crypto.createHmac("sha256",key).update(JSON.stringify([...pair,setup,code])).digest("hex");
}
function deliver(message) {
  return new Promise((resolve,reject)=>{
  const child=execFile("python3", [path.resolve(__dirname,"../../../runtime/gmail.py"),"send"],
    {timeout:30000,env:{HOME:process.env.HOME,PATH:process.env.PATH}},
    err=>err?reject(new Error("SMTP failure")):resolve());
  child.stdin.on("error",()=>{});
  child.stdin.end(JSON.stringify(message));
  });
}
exports.issue = async (pair,setup,send=deliver)=>{
  const code=String(crypto.randomInt(100000000)).padStart(8,"0");
  const result=await pool.query(`UPDATE investigator_registry SET
    requested_at=coalesce(requested_at,now()), code_mac=$3::text,sent_at=now(),
    failures=CASE WHEN blocked_until IS NOT NULL OR sent_at <= now()-interval '5 minutes'
                  THEN 0 ELSE failures END,blocked_until=NULL
    WHERE employee_id=$1::text AND official_email=$2::text
    AND retired_at IS NULL AND enrolled_at IS NULL
    AND (blocked_until IS NULL OR blocked_until<=now())
    AND (sent_at IS NULL OR sent_at<=now()-interval '60 seconds')
    AND ((NOT $4::boolean AND decision IS NULL AND verified_at IS NULL)
      OR ($4::boolean AND decision='approve' AND verified_at IS NOT NULL))
    AND NOT EXISTS (SELECT 1 FROM users WHERE lower(trim(email))=$2::text)
    RETURNING official_email,sent_at`,[...pair,mac(pair,setup,code),setup]);
  if(!result.rows[0])return null;
  // Only the admin endpoint waits for SMTP. Public responses never disclose eligibility.
  const kind=setup?"password setup":"email verification";
  const delivery=Promise.resolve().then(()=>send({email:result.rows[0].official_email,code,setup,issued:result.rows[0].sent_at}))
    .then(()=>{console.info("ForensiChain · Gmail accepted "+kind+" message");return true})
    .catch(async()=>{
      console.error("ForensiChain · "+kind+" email failed. Check Gmail configuration and connectivity.");
      // Invalidate only the failed code. Retain the cooldown to limit repeated sends.
      try{await pool.query("UPDATE investigator_registry SET code_mac=NULL WHERE employee_id=$1 AND code_mac=$2",
        [pair[0],mac(pair,setup,code)])}catch{console.error("Could not clear failed delivery")}
      return false;
    });
  return {delivery};
};

async function transaction(work) {
  const db=await pool.connect();
  try {
    await db.query("BEGIN");
    const result=await work(db);
    await db.query("COMMIT");
    return result;
  } catch(error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {db.release()}
}

exports.confirm = (pair,setup,code,password)=>transaction(async db=>{
  const {rows:[r]}=await db.query(`SELECT full_name,official_email,code_mac
    FROM investigator_registry WHERE employee_id=$1::text AND official_email=$2::text
    AND retired_at IS NULL AND enrolled_at IS NULL AND code_mac IS NOT NULL
    AND failures<5 AND sent_at>clock_timestamp()-interval '5 minutes'
    AND ((NOT $3::boolean AND decision IS NULL AND verified_at IS NULL)
      OR ($3::boolean AND decision='approve' AND verified_at IS NOT NULL))
    AND NOT EXISTS (SELECT 1 FROM users WHERE lower(trim(email))=$2::text)
    FOR UPDATE`,[...pair,setup]);
  if(!r)return false;
  if(!crypto.timingSafeEqual(Buffer.from(r.code_mac),Buffer.from(mac(pair,setup,code)))){
    await db.query(`UPDATE investigator_registry SET failures=failures+1,
      blocked_until=CASE WHEN failures>=4 THEN now()+interval '10 minutes' END,
      code_mac=CASE WHEN failures>=4 THEN NULL ELSE code_mac END WHERE employee_id=$1`,[pair[0]]);
    return false;
  }
  if(setup){
    const hashed=await bcrypt.hash(password,12);
    await db.query(`INSERT INTO users(full_name,email,password_hash,role,mfa_required)
      VALUES ($1,$2,$3,'investigator',true)`,[r.full_name,r.official_email,hashed]);
  }
  await db.query(`UPDATE investigator_registry SET code_mac=NULL,failures=0,
    verified_at=coalesce(verified_at,now()),enrolled_at=CASE WHEN $2::boolean THEN now() ELSE NULL END
    WHERE employee_id=$1`,[pair[0],setup]);
  return true;
});

exports.decisionHandler=send=>async(req,res)=>{
  const {employee_id:id,decision,reason=""}=req.body||{};
  if(typeof id!=="string" || !["approve","reject"].includes(decision) ||
     typeof reason!=="string" || reason.length>300 || (decision==="reject"&&!reason.trim()))
    return res.status(400).json({error:"Choose a decision and give a reason for rejection."});
  try{
    const result=await pool.query(`WITH changed AS (
      UPDATE investigator_registry SET decision=$2::text,code_mac=NULL,sent_at=NULL
      WHERE employee_id=$1::text AND retired_at IS NULL AND verified_at IS NOT NULL
      AND decision IS NULL AND enrolled_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM users WHERE lower(trim(email))=official_email)
      RETURNING employee_id,decision)
      INSERT INTO investigator_decisions(employee_id,decision,actor,reason)
      SELECT employee_id,decision,$3::integer,$4::text FROM changed`,
      [id,decision,req.user.user_id,reason.trim()]);
    if(!result.rowCount)return res.status(409).json({error:"No pending verified request. Refresh registry."});
    if(decision==="reject")return res.json({message:"Rejection recorded."});
    try{
      const {rows:[r]}=await pool.query("SELECT official_email FROM investigator_registry WHERE employee_id=$1",[id]);
      const issued=await exports.issue([id,r.official_email],true,send);
      if(issued && await issued.delivery)
        return res.json({message:"Approved. Gmail accepted the password setup email. The applicant can now use Finish setup."});
    }catch{console.error("ForensiChain · setup email could not be requested")}
    return res.json({message:"Approval saved. Email delivery unconfirmed. Check the server log and use Finish setup to request a fresh code."});
  }catch{return res.status(503).json({error:"Could not save decision."})}
};
exports.decide=exports.decisionHandler(deliver);
exports.deliver=deliver;
