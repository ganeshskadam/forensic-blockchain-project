const db=require("../db");
const bcrypt=require("bcrypt");
const crypto=require("node:crypto");
const auth=require("./authenticator");
const mail=require("./enrollment");

// Single-process demo. Restart discards outstanding codes. No raw codes in storage.
const pending=new Map(), attempts=new Map(), busy=new Set();
const key=crypto.randomBytes(32);
const digest=(id,email,code)=>crypto.createHmac("sha256",key).update(JSON.stringify([id,email,code])).digest();
const allowed=new Set(["investigator","forensic_analyst","legal_staff"]);
const deny=(status,message)=>{throw Object.assign(new Error(message),{publicStatus:status})};
const conflict=()=>deny(409,"Account or email unavailable. Refresh and check the address.");
async function transaction(fn){
  const c=await db.connect();
  try{
    await c.query("BEGIN");
    const out=await fn(c);
    await c.query("COMMIT");
    return out;
  }catch(e){await c.query("ROLLBACK");throw e}
  finally{c.release()}
}
async function check(c,actor,target,version,email){
  const {rows}=await c.query(`SELECT user_id,role,email,session_version,password_hash,mfa_secret,
    mfa_step,mfa_required,mfa_until>now() AS locked FROM users
    WHERE user_id IN ($1,$2) AND disabled_at IS NULL ORDER BY user_id FOR UPDATE`,[actor.user_id,target]);
  const a=rows.find(u=>u.user_id===actor.user_id),t=rows.find(u=>u.user_id===target);
  if(!a||!t||!allowed.has(t.role)||a.role!==actor.role||a.session_version!==actor.session_version||
    t.session_version!==version||(a!==t&&a.role!=="admin"))conflict();
  const old=t.email.trim().toLowerCase();
  if(!old||old===email)conflict();
  const found=await c.query(`SELECT 1 FROM users WHERE lower(trim(email))=$1::text
    OR (lower(trim(email))=$2::text AND user_id<>$3)
    UNION ALL SELECT 1 FROM investigator_registry WHERE official_email=$1::text
    OR (official_email=$2::text AND enrolled_at IS NULL)`,[email,old,target]);
  if(found.rowCount)conflict();
  return {a,t,old};
}
async function request(actor,target,b){
  const assisted=actor.user_id!==target;
  const email=typeof b.email==="string"?b.email.trim().toLowerCase():"";
  const reason=assisted&&typeof b.reason==="string"?b.reason.trim():"";
  const version=assisted?b.version:actor.session_version;
  if(assisted&&(actor.role!=="admin"||b.checked!==true||reason.length<5||reason.length>200))
    deny(403,"An administrator must verify identity and provide a reason.");
  if(!Number.isInteger(version)||email.length>150||!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)||
     email.includes("..")||typeof b.password!=="string"||!b.password||Buffer.byteLength(b.password)>72)
    deny(400,"Enter a valid address and your current password.");
  const recent=(attempts.get(actor.user_id)||[]).filter(n=>n>Date.now()-300000);
  if(recent.length>=5||pending.get(target)?.sent>Date.now()-60000)deny(429,"Please wait before requesting another code.");
  attempts.set(actor.user_id,[...recent,Date.now()]);
  const old=await transaction(async c=>{
    const {a,old}=await check(c,actor,target,version,email);
    if(a.locked||!await bcrypt.compare(b.password,a.password_hash))deny(403,"Check your password and authenticator.");
    if((assisted||a.mfa_required)&&!a.mfa_secret)deny(403,"Set up your authenticator first.");
    if(a.mfa_secret){
      const step=auth.match(auth.open(a.user_id,a.mfa_secret),String(b.factor||""),a.mfa_step);
      if(step===null)deny(403,"Enter a fresh authenticator code.");
      await c.query("UPDATE users SET mfa_step=$1 WHERE user_id=$2",[step,a.user_id]);
    }
    await c.query("INSERT INTO workspace_events(actor_id,target_id,action,details) VALUES($1,$2,'requested email change',$3::jsonb)",
      [actor.user_id,target,JSON.stringify({reason})]);
    return old;
  });
  const code=String(crypto.randomInt(100000000)).padStart(8,"0"),sent=Date.now();
  const entry={actor:{user_id:actor.user_id,role:actor.role,session_version:actor.session_version},
    version,email,old,sent,left:5,hash:digest(target,email,code)};
  pending.delete(target);
  await mail.deliver({kind:"changeEmail",email,code,issued:new Date(sent)});
  pending.set(target,entry);
  return {sent:true};
}
async function confirm(user,b){
  const id=user.user_id,p=pending.get(id);
  if(!p||p.sent+300000<=Date.now()||p.version!==user.session_version||p.left<=0)
    deny(409,"No active request. Request a new code.");
  if(typeof b.code!=="string"||!/^\d{8}$/.test(b.code)||b.email?.trim().toLowerCase()!==p.email||
    !crypto.timingSafeEqual(p.hash,digest(id,p.email,b.code))){
    p.left--;
    deny(400,p.left?"Check the new address and code. Attempts remaining · "+p.left:"Code blocked. Request a new code.");
  }
  await transaction(async c=>{
    await c.query("LOCK TABLE users, investigator_registry IN SHARE ROW EXCLUSIVE MODE");
    const {old}=await check(c,p.actor,id,p.version,p.email);
    if(old!==p.old||Date.now()>=p.sent+300000)conflict();
    await c.query("UPDATE investigator_registry SET official_email=$1::text,verified_at=now(),code_mac=NULL WHERE official_email=$2::text AND enrolled_at IS NOT NULL",[p.email,old]);
    await c.query("UPDATE users SET email=$1,session_version=session_version+1 WHERE user_id=$2",[p.email,id]);
    await c.query("INSERT INTO workspace_events(actor_id,target_id,action) VALUES($1,$2,'changed email')",[p.actor.user_id,id]);
  });
  pending.delete(id);
  // Delivery cannot roll back a committed change. Avoid sending to demo placeholders.
  if(!/@(test\.com|example\.(com|org|net))$|\.(invalid|test|localhost)$/i.test(p.old)){
    try{await mail.deliver({email:p.old,kind:"emailChanged"})}
    catch{
      await db.query("INSERT INTO workspace_events(actor_id,target_id,action) VALUES($1,$1,'email notification failed')",[id]).catch(()=>{});
      return {changed:true,warning:"Previous inbox notification failed."};
    }
  }
  return {changed:true};
}
module.exports=async(req,res)=>{
  res.set("Cache-Control","no-store");
  const b=req.body||{},u=req.user;
  const target=b.target??u.user_id;
  if(!Number.isSafeInteger(target)||target<=0||target>2147483647||
    (target===u.user_id?!allowed.has(u.role):u.role!=="admin")||
    (b.op!=="request"&&(b.op!=="confirm"||target!==u.user_id)))return res.status(403).json({error:"This email change is not permitted."});
  if(busy.has(target)||busy.has(u.user_id))return res.status(429).json({error:"A request is already in progress."});
  busy.add(target);busy.add(u.user_id);
  try{return res.json(await (b.op==="request"?request(u,target,b):confirm(u,b)))}
  catch(e){return res.status(e.publicStatus||503).json({error:e.publicStatus?e.message:"Could not complete the request. Check the mail service and retry."})}
  finally{busy.delete(target);busy.delete(u.user_id)}
};
