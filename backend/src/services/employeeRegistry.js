const enrollment = require("./enrollment");
const pool = require("../db");

function clean(value, max) {
  if (typeof value !== "string" || value.length > max || /[\x00-\x1f\x7f]/.test(value)) return "";
  return value.trim();
}
function identity(body) {
  const id = clean(body?.employee_id,40);
  const email = clean(body?.email,150).toLowerCase();
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/.test(id) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return [id.toUpperCase(),email];
}

// Single-process demo. Bound memory and count malformed requests too.
const attempts = new Map();
function limited(ip) {
  const now = Date.now();
  for (const [key,entry] of attempts) if (entry.until <= now) attempts.delete(key);
  if (!attempts.has(ip)) {
    if (attempts.size >= 4096) return true;
    attempts.set(ip,{count:0,until:now+600000});
  }
  return ++attempts.get(ip).count > 10;
}
function unavailable(res) {
  return res.status(503).json({error:"Registration service unavailable. Contact an administrator."});
}
exports.request = async (req,res) => {
  if (limited(req.ip)) return res.status(429).json({error:"Too many requests. Try again in 10 minutes."});
  const pair = identity(req.body);
  if (!pair) return res.status(400).json({error:"Enter an employee ID and official email."});
  try {
    await enrollment.issue(pair,req.body.setup===true);
    return res.status(202).json({message:"If eligible, check your registered inbox and spam folder. Use only the newest code for this step."});
  } catch { return unavailable(res); }
};
exports.confirm=async(req,res)=>{
  if(limited("verify:"+req.ip))return res.status(429).json({error:"Too many attempts. Wait 10 minutes."});
  const pair=identity(req.body);
  const {code,password}=req.body||{};
  const setup=req.body?.setup===true;
  if(!pair || typeof code!=="string" || !/^[0-9]{8}$/.test(code))
    return res.status(400).json({error:"Enter your employee ID, email and eight-digit code."});
  if(setup && (typeof password!=="string" || password.length<12 || Buffer.byteLength(password)>72 ||
    !password.trim() || password.includes("\0")))
    return res.status(400).json({error:"Use at least 12 characters and at most 72 bytes."});
  try{
    const ok=await enrollment.confirm(pair,setup,code,password);
    if(!ok)return res.status(400).json({error:"Check the employee ID, email and latest code for this step. Codes expire in 5 minutes. After five failed attempts, wait 10 minutes."});
    return res.json({message:setup?"Account created. Sign in with your official email.":"Email verified. After admin approval, check your inbox for a separate password setup code, then select Finish setup."});
  }catch{return unavailable(res)}
};
exports.list = async (req,res) => {
  try {
    const {rows} = await pool.query(`SELECT r.employee_id,r.official_email,r.full_name,r.department,r.designation,
      r.retired_at,r.requested_at,r.verified_at,r.decision,r.enrolled_at,
      d.actor,d.reason,d.decided_at,
      EXISTS (SELECT 1 FROM users WHERE lower(trim(email))=r.official_email) AS linked
      FROM investigator_registry r LEFT JOIN investigator_decisions d USING(employee_id) ORDER BY retired_at NULLS FIRST, requested_at DESC NULLS LAST, employee_id`);
    return res.set("Cache-Control","no-store").json(rows);
  } catch { return unavailable(res); }
};
exports.add = async (req,res) => {
  const pair = identity(req.body);
  const fields = ["full_name","department","designation"].map(k=>clean(req.body?.[k],k==="full_name"?150:100));
  if (!pair || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(pair[1]) || fields.some(v=>!v)) return res.status(400).json({error:"Check all five employee fields."});
  try {
    const result = await pool.query(`INSERT INTO investigator_registry
      (employee_id,official_email,full_name,department,designation,created_by)
      SELECT $1::text,$2::text,$3::text,
      $4::text,$5::text,$6::integer WHERE NOT EXISTS
      (SELECT 1 FROM users WHERE lower(trim(email))=$2)
      ON CONFLICT DO NOTHING`,[...pair,...fields,req.user.user_id]);
    if (!result.rowCount) return res.status(409).json({error:"Employee ID or email already registered."});
    return res.status(201).json({message:"Employee added."});
  } catch { return unavailable(res); }
};
exports.retire = async (req,res) => {
  const pair = identity(req.body);
  if (!pair) return res.status(400).json({error:"Invalid entry."});
  try {
    const result = await pool.query(`UPDATE investigator_registry SET retired_at=now(),retired_by=$3
      WHERE employee_id=$1 AND official_email=$2 AND retired_at IS NULL`,[...pair,req.user.user_id]);
    if (!result.rowCount) return res.status(409).json({error:"Entry unavailable. Refresh the registry."});
    return res.json({message:"Entry retired."});
  } catch { return unavailable(res); }
};
