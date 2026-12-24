const crypto=require("node:crypto");
const jwt=require("jsonwebtoken");
const db=require("../db");
const a=require("./authenticator");
const challenges=new Map();
function session(u){
  const {user_id,full_name,email,role,session_version}=u;
  const token=jwt.sign({user_id,email,role,session_version},process.env.JWT_SECRET,
    {expiresIn:process.env.JWT_EXPIRES_IN});
  return {token,user:{user_id,full_name,email,role},message:"Login successful"};
}
function challenge(u,enroll,proof=null){
  const now=Date.now();
  for(const [id,c] of challenges)if(c.expires<=now)challenges.delete(id);
  if(challenges.size>=1000)throw Error("Challenge capacity");
  const id=crypto.randomBytes(32).toString("hex");
  const secret=enroll?crypto.randomBytes(20):null;
  const result={challenge:id,stage:enroll?"enroll":"verify"};
  if(u.role==="admin"){
    result.admin=true;
    result.hasOfflineKey=u.mfa_codes.some(v=>v.startsWith("offline:"));
  }
  if(secret){
    a.key();
    result.qr=a.qr(secret,u.user_id);
    result.manual=a.base32(secret);
  }
  challenges.set(id,{uid:u.user_id,version:u.session_version,role:u.role,expires:now+300000,secret,proof});
  return result;
}
exports.begin=(u,optIn)=>{
  if(u.mfa_secret)return challenge(u,false);
  if(u.mfa_required || optIn===true)return challenge(u,true);
  return session(u);
};
async function log(client,id,action,target=id){
  await client.query("INSERT INTO workspace_events(actor_id,target_id,action) VALUES($1,$2,$3)",[id,target,action]);
}
async function locked(work){
  const client=await db.connect();
  try{
    await client.query("BEGIN");
    const out=await work(client);
    await client.query("COMMIT");
    return out;
  }catch(err){
    await client.query("ROLLBACK");throw err;
  }finally{client.release()}
}
const expired=[409,{error:"Sign in again. The security request expired or the account changed."}];
const blocked=[429,{error:"Too many attempts. Wait 10 minutes and sign in again."}];
// Keep the admin-only digest separate from ordinary recovery code digests.
function offlineKey(){
  return "FC-"+crypto.randomBytes(20).toString("hex").toUpperCase().match(/.{5}/g).join("-");
}
function offlineDigest(id,key){
  return "offline:"+a.digest("ForensiChain:admin:"+id+":"+key);
}
function proofValid(u,hash){
  if(hash.startsWith("offline:"))return u.role==="admin" && u.mfa_codes.includes(hash);
  return u.mfa_codes.includes(hash) || (u.role!=="admin" && u.reset_live && u.mfa_reset===hash);
}
async function check(client,c,value,rotate,renew){
  const {rows:[u]}=await client.query(`SELECT user_id,full_name,email,role,session_version,
    mfa_secret,mfa_step,mfa_codes,mfa_attempts,mfa_reset,
    mfa_reset_until>now() AS reset_live,mfa_until>now() AS blocked
    FROM users WHERE user_id=$1 AND disabled_at IS NULL FOR UPDATE`,[c.uid]);
  if(!u || u.session_version!==c.version || u.role!==c.role || c.expires<=Date.now())return expired;
  if(u.blocked)return blocked;
  if(c.secret && (u.mfa_secret ? !c.proof||!proofValid(u,c.proof) : !!c.proof))return expired;
  if(!c.secret&&!u.mfa_secret)return expired;
  const proof=/^FC[- ]/i.test(value)?offlineDigest(u.user_id,value):a.digest(value);
  if(!c.secret && proofValid(u,proof)){
    // A backup code authorizes replacement only. No session until the new phone is confirmed.
    await log(client,c.uid,proof.startsWith("offline:")?"started personal offline key recovery":"started authenticator recovery");
    return [200,challenge(u,true,proof)];
  }
  const step=a.match(c.secret||a.open(c.uid,u.mfa_secret),value,c.secret?-1:u.mfa_step);
  if(step===null){
    const count=u.mfa_attempts+1;
    await client.query(`UPDATE users SET mfa_attempts=$2::integer,
      mfa_until=CASE WHEN $3::boolean THEN now()+interval '10 minutes' ELSE NULL END WHERE user_id=$1`,
      [c.uid,count>=5?0:count,count>=5]);
    await log(client,c.uid,count>=5?"authenticator temporarily locked":"authenticator verification failed");
    return count>=5?blocked:[400,{error:"Invalid or already used code. Check your phone clock and try the next code."}];
  }
  let codes,emergency;
  const hadKey=u.mfa_codes.some(v=>v.startsWith("offline:"));
  if(u.role==="admin" && (c.secret || !hadKey || rotate || renew))emergency=offlineKey();
  if(c.secret){
    codes=Array.from({length:8},()=>a.recovery());
    const digests=codes.map(a.digest);
    if(emergency)digests.push(offlineDigest(c.uid,emergency));
    await client.query(`UPDATE users SET mfa_secret=$2,mfa_codes=$3::text[],mfa_step=$4,
      mfa_attempts=0,mfa_until=NULL,mfa_required=true,mfa_reset=NULL,mfa_reset_until=NULL,
      session_version=session_version+1 WHERE user_id=$1`,[c.uid,a.seal(c.uid,c.secret),digests,step]);
    u.session_version++;
    await log(client,c.uid,c.proof?"replaced authenticator":"enabled authenticator");
  }else{
    if(emergency){
      if(renew)codes=Array.from({length:8},()=>a.recovery());
      const digests=renew?codes.map(a.digest):u.mfa_codes.filter(v=>!v.startsWith("offline:"));
      digests.push(offlineDigest(c.uid,emergency));
      await client.query(`UPDATE users SET mfa_step=$2,mfa_attempts=0,mfa_until=NULL,
        mfa_codes=$3::text[],session_version=session_version+1 WHERE user_id=$1`,[c.uid,step,digests]);
      u.session_version++;
    }else{
      await client.query("UPDATE users SET mfa_step=$2,mfa_attempts=0,mfa_until=NULL WHERE user_id=$1",[c.uid,step]);
    }
    await log(client,c.uid,"authenticator verified");
  }
  if(emergency)await log(client,c.uid,hadKey?"replaced personal offline key":"created personal offline key");
  return [200,{...session(u),codes,emergency}];
}
exports.verify=async(req,res)=>{
  res.set("Cache-Control","no-store");
  const {challenge:id,code}=req.body||{};
  const c=challenges.get(id);
  if(!c || c.busy || c.expires<=Date.now())return res.status(409).json(expired[1]);
  if(typeof code!=="string"||code.length>64||!code.trim())return res.status(400).json({error:"Enter a code."});
  c.busy=true;
  try{
    const [status,data]=await locked(client=>check(client,c,code.trim(),req.body.rotate===true,req.body.renew===true));
    if(status!==400)challenges.delete(id);
    if(status===200&&data.emergency&&data.codes)require("./personalMail").offer(data,c.uid);
    return res.status(status).json(data);
  }catch{
    return res.status(503).json({error:"Authenticator unavailable. Check the server key and database."});
  }finally{c.busy=false}
};
exports.assist=async(req,res)=>{
  const id=req.body?.target;
  if(!Number.isInteger(id)||id===req.user.user_id)return res.status(400).json({error:"Choose another user."});
  const code=a.recovery();
  const done=await locked(async client=>{
    const {rows:[actor]}=await client.query(`SELECT user_id FROM users WHERE user_id=$1 AND role='admin'
      AND disabled_at IS NULL AND session_version=$2 AND mfa_secret IS NOT NULL FOR UPDATE`,
      [req.user.user_id,req.user.session_version]);
    if(!actor)return false;
    const result=await client.query(`UPDATE users SET mfa_reset=$2,mfa_reset_until=now()+interval '15 minutes',
      session_version=session_version+1 WHERE user_id=$1 AND role<>'admin' AND disabled_at IS NULL
      AND mfa_secret IS NOT NULL AND session_version=$3`,[id,a.digest(code),req.body.version]);
    if(!result.rowCount)return false;
    await log(client,actor.user_id,"issued authenticator recovery code",id);
    return true;
  });
  if(!done)return res.status(409).json({error:"Enroll the acting admin first and refresh the user list. Only active non-admin accounts with an authenticator qualify."});
  return res.set("Cache-Control","no-store").json({code});
};
