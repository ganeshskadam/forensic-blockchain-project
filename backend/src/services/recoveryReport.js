const path=require("node:path");
const {createHash}=require("node:crypto");
const {Writable}=require("node:stream");
const {pipeline}=require("node:stream/promises");
const archiver=require("archiver");
const PDF=require("../../../runtime/node_modules/pdfkit");
const fs=require("node:fs");
const {load}=require("./recoveryHistory");
const {reviews}=require("./legacyReviews");
archiver.registerFormat("rc9-encrypted",require("archiver-zip-encrypted"));

function clean(value){
  return String(value).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g," ");
}
function check(result){
  if(!result)return "UNAVAILABLE";
  return "SHA-256 "+(result.hash?"match":"MISMATCH")+" / size "+(result.size?"match":"MISMATCH");
}
async function render({actor,time,runs,legacy,audit}){
  const doc=new PDF({size:"A4",margins:{left:42,right:42,top:78,bottom:62},bufferPages:true,
    info:{Title:"Recovery and exception report"}});
  const chunks=[];
  const finished=new Promise((resolve,reject)=>{
    doc.on("data",chunk=>chunks.push(chunk));
    doc.once("end",()=>resolve(Buffer.concat(chunks)));
    doc.once("error",reject);
  });
  const font="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
  if(fs.existsSync(font))doc.registerFont("Body",font);
  const body=fs.existsSync(font)?"Body":"Helvetica";
  function line(text,size=10,color="#25394b",face=body){
    doc.font(face).fontSize(size).fillColor(color).text(clean(text),42,doc.y,{width:510,lineGap:2});
    doc.moveDown(0.35);
  }
  function title(text){
    if(doc.y>690)doc.addPage();
    doc.moveDown(0.5);
    line(text,14,"#006858","Helvetica-Bold");
  }
  line("Recovery and exception report",23,"#122d40","Helvetica-Bold");
  line("Generated "+time+"   /   Requested by admin #"+actor);
  line("Private demo report. File checks and reviews reflect the export run. Blockchain results come from the saved audit. No new blockchain audit was performed.");
  title("01    Recovery checks");
  if(!runs.length)line("No RC9 recovery folders found.");
  for(const run of runs){
    if(run.unavailable){line("Recovery log incomplete or unreadable. Review offline.",11,"#a12b19");continue;}
    line("Recovery recorded "+run.time+"   /   Admin #"+run.admin);
    for(const f of run.files){
      if(doc.y>625)doc.addPage();
      line(f.id,12,"#123148","Helvetica-Bold");
      line("Quarantine   /   expected "+f.before+" bytes   /   "+check(f.quarantine));
      line("Logged SHA-256   "+f.beforeHash,9,"#375771","Courier");
      line("Current file   /   expected "+f.registered+" bytes   /   "+check(f.current));
      line("Recovery target  "+f.registeredHash,9,"#375771","Courier");
    }
  }
  line("Quarantine is compared with the local log. Current files require matching registration details. A match alone cannot establish provenance.");
  title("02    Invalid registered hashes");
  const acknowledged=legacy.filter(r=>r.acknowledged).length;
  line(acknowledged+" acknowledged   /   "+(legacy.length-acknowledged)+" awaiting review");
  line("Acknowledgement records a decision. Screening remains blocked. Only currently invalid registrations are listed.");
  for(const r of legacy){
    if(doc.y>690)doc.addPage();
    line(r.id+"   /   Case "+(r.caseId??"unassigned")+"   /   "+(r.acknowledged?"Acknowledged":"Awaiting review"),12,"#123148","Helvetica-Bold");
    for(const h of r.history){
      line(new Date(h.occurred_at).toISOString()+"   /   Admin #"+h.actor+"   /   "+h.action+(h.sameRecord?"":"   /   Earlier registration"),9,"#006858");
      line("Reviewer note: "+h.reason);
    }
  }
  doc.addPage();
  title("03    Saved forensic audit");
  line(audit.id,9);
  line("Saved "+new Date(audit.time).toISOString()+"   /   "+audit.status,12,"#824300");
  line("Both report files matched the local SHA256SUMS manifest. Preservation checks passed: "+audit.checks.filter(c=>c.pass).length+" / "+audit.checks.length);
  for(const c of audit.checks)if(!c.pass)line("Check requires review: "+c.name);
  line("Local replay receipts do not establish original transaction history. Journal checks can include several findings per record.");
  for(const m of audit.modules){
    if(doc.y>695)doc.addPage();
    line(m.name+"   /   "+m.status,11,"#006858","Helvetica-Bold");
    if(!m.details)continue;
    const {metrics,classifications,guide,replay}=m.details;
    if(replay)line("Replay events confirmed. Historical findings remain open.");
    if(!metrics.length)line("Counts unavailable.");
    for(const group of [metrics,classifications]){
      if(group.length)line(group.map(x=>x.key.replaceAll("_"," ")+" = "+x.value).join("   /   "),9);
    }
    if(m.status!=="PASS")line(guide,9);
  }
  const {count}=doc.bufferedPageRange();
  for(let i=0;i<count;i++){
    doc.switchToPage(i);
    doc.rect(42,30,511,3).fill("#008871");
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#234356")
      .text("FORENSIC CORE    /    RESTRICTED                                     RECOVERY REVIEW     /     RC9",42,43,{lineBreak:false});
    doc.font("Helvetica").text("PRIVATE     /     "+time+"                                      Page "+(i+1)+" of "+count,42,801,{lineBreak:false});
  }
  doc.end();
  return finished;
}
async function pack(pdf,password){
  const archive=archiver.create("rc9-encrypted",{encryptionMethod:"aes256",password,zlib:{level:6}});
  const chunks=[];
  const done=pipeline(archive,new Writable({write(chunk,enc,cb){chunks.push(chunk);cb();}}));
  const hash=createHash("sha256").update(pdf).digest("hex");
  archive.append(pdf,{name:"recovery.pdf"});
  archive.append(hash+"  recovery.pdf\n",{name:"SHA256SUMS"});
  await Promise.all([done,archive.finalize()]);
  return Buffer.concat(chunks);
}
async function download(req,res){
  res.set("Cache-Control","private, no-store");
  if(req.user?.role!=="admin"||!Number.isSafeInteger(req.user.user_id))return res.sendStatus(403);
  const password=req.body?.password;
  if(typeof password!=="string"||password.trim().length<12||password.length>128||password.includes("\0"))return res.sendStatus(400);
  try{
    const db=require("../db");
    const root=path.resolve(__dirname,"../..");
    const audit=await require("./reviewSummary").latest(path.join(root,"audit-reports"));
    if(!audit)return res.sendStatus(409);
    const runs=await load(root,db,true);
    const legacy=await reviews(db);
    const time=new Date().toISOString();
    const pdf=await render({actor:req.user.user_id,time,runs,legacy,audit});
    const zip=await pack(pdf,password);
    res.attachment("recovery-report.zip").send(zip);
  }catch{res.sendStatus(503)}
}
module.exports={download,render,pack};
