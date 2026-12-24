const crypto=require("node:crypto");
const path=require("node:path");
const db=require("../db");
const {execFile}=require("node:child_process");
const render=require("./personalPdf");
const tickets=new Map();
const sha=s=>crypto.createHash("sha256").update(s).digest("hex");
const digest=({emergency,codes})=>sha(JSON.stringify([emergency,codes]));
// Keep only a fingerprint of the just-issued set. No stored recovery values.
exports.offer=(data,id)=>{
  if(!data.emergency||data.codes?.length!==8)return;
  const expires=Date.now()+300000;
  const entry={expires,expected:digest(data),session:sha(data.token),tries:0};
  tickets.set(id,entry);
  setTimeout(()=>{if(tickets.get(id)===entry)tickets.delete(id)},300000).unref();
};
function mail(payload){
  return new Promise((resolve,reject)=>{
    const p=execFile("python3",[path.resolve(__dirname,"../../../runtime/gmail.py"),"send"],
      {env:{HOME:process.env.HOME,PATH:process.env.PATH},timeout:30000},
      err=>err?reject(Error("Email failed")):resolve());
    p.stdin.on("error",()=>{});
    p.stdin.end(JSON.stringify(payload));
  });
}
function audit(id,action){
  return db.query("INSERT INTO workspace_events(actor_id,target_id,action) VALUES($1,$1,$2)",[id,action]);
}
exports.handlers=(send=mail)=>async(req,res)=>{
  res.set("Cache-Control","no-store");
  const id=req.user.user_id;
  const t=tickets.get(id);
  const body=req.body||{};
  if(req.user.role!=="admin"||!t||t.expires<=Date.now()||t.session!==sha(req.headers.authorization.slice(7)))
    return res.status(403).json({error:"This private export is no longer available. Save your codes offline."});
  if(t.busy)return res.status(409).json({error:"A request is in progress."});
  t.busy=true;
  try{
    if(body.action==="prepare"){
      if(t.expected!==digest(body))return res.status(400).json({error:"Recovery set does not match."});
      const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
      if(email.length>150||!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)||/@test\.com$|\.(invalid|test|example)$/.test(email))
        return res.status(400).json({error:"Enter a real inbox you control."});
      if(Date.now()<t.next||t.attempts>=3||t.tries>=5)
        return res.status(429).json({error:"Wait 60 seconds between requests. Maximum three sends per set."});
      t.next=Date.now()+60000;t.attempts=(t.attempts||0)+1;
      t.otp=null;t.pdf=null;
      const password=crypto.randomBytes(16).toString("hex");
      const pdf=await render(id,body.emergency,body.codes,password);
      const code=String(crypto.randomInt(100000000)).padStart(8,"0");
      await send({kind:"verifyBackup",email,code,issued:new Date(t.expires-300000).toISOString()});
      t.email=email;t.otp=sha(code);t.pdf=pdf;
      return res.json({password});
    }
    if(body.action!=="send"||!t.otp||!t.pdf||t.tries>=5)
      return res.status(400).json({error:"Start a new email verification."});
    if(typeof body.code!=="string"||!crypto.timingSafeEqual(Buffer.from(t.otp),Buffer.from(sha(body.code)))){
      if(++t.tries>=5){t.otp=null;t.pdf=null}
      return res.status(400).json({error:t.tries>=5?"Too many attempts. Save your codes offline.":"Incorrect email code."});
    }
    const live=await db.query("SELECT user_id FROM users WHERE user_id=$1 AND session_version=$2 AND role='admin' AND disabled_at IS NULL",[id,req.user.session_version]);
    if(!live.rowCount||tickets.get(id)!==t||t.expires<=Date.now())return res.status(409).json({error:"Session changed or expired."});
    await audit(id,"requested encrypted personal recovery PDF");
    tickets.delete(id);
    await send({kind:"encryptedBackup",email:t.email,pdf:t.pdf.toString("base64")});
    await audit(id,"mail server accepted encrypted personal recovery PDF").catch(()=>console.warn("Recovery delivery audit unavailable"));
    return res.json({message:"Gmail accepted your encrypted PDF. Keep the password separate."});
  }catch{
    return res.status(503).json({error:"Delivery unconfirmed. Keep your offline copy and check Gmail."});
  }finally{t.busy=false}
};
exports.deliver=exports.handlers();
