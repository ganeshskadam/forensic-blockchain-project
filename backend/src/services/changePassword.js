const db=require("../db");
const bcrypt=require("bcrypt");
const attempts=new Map();
module.exports=async function changePassword(req,res){
  const {current,next}=req.body||{};
  const {user_id:id,session_version:version}=req.user;
  if(typeof current!=="string"||!current||typeof next!=="string"||next.trim().length<12||
      Buffer.byteLength(next)>72||current===next||next.includes("\0"))
    return res.status(400).json({error:"Choose a different password with at least 12 characters and up to 72 UTF-8 bytes."});
  const now=Date.now();
  const recent=(attempts.get(id)||[]).filter(t=>now-t<300000);
  if(recent.length>=5)return res.status(429).json({error:"Please wait five minutes before trying again."});
  attempts.set(id,[...recent,now]);
  try{
    const {rows:[user]}=await db.query("SELECT password_hash FROM users WHERE user_id=$1 AND disabled_at IS NULL AND session_version=$2",[id,version]);
    if(!user||!await bcrypt.compare(current,user.password_hash))
      return res.status(403).json({error:"Current password could not be verified."});
    if(await bcrypt.compare(next,user.password_hash))return res.status(400).json({error:"Choose a different password."});
    const digest=await bcrypt.hash(next,12);
    const result=await db.query(`WITH changed AS (
      UPDATE users SET password_hash=$1,session_version=session_version+1
      WHERE user_id=$2 AND session_version=$3 AND disabled_at IS NULL RETURNING user_id)
      INSERT INTO workspace_events(actor_id,target_id,action)
      SELECT user_id,user_id,'changed password' FROM changed`,[digest,id,version]);
    if(!result.rowCount)return res.status(409).json({error:"Account changed. Sign in again."});
    attempts.delete(id);
    res.json({changed:true});
  }catch{res.status(503).json({error:"Password change unavailable."})}
};
