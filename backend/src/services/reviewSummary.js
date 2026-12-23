const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const pool=require("../db");
const {findings}=require("./auditFindings");

async function read(dir,name,limit){
  const file=await fs.promises.open(path.join(dir,name),fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try{
    const info=await file.stat();
    if(!info.isFile()||info.size>limit||info.nlink!==1)throw Error();
    const bytes=Buffer.alloc(info.size);
    for(let pos=0;pos<bytes.length;){
      const {bytesRead}=await file.read(bytes,pos,bytes.length-pos,pos);
      if(!bytesRead)throw Error();
      pos+=bytesRead;
    }
    return bytes;
  }finally{await file.close()}
}
async function latest(root){
  if(!(await fs.promises.lstat(root)).isDirectory())throw Error();
  const id=(await fs.promises.readdir(root)).filter(s=>/^FORENSIC-AUDIT-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-[a-f0-9]{8}$/.test(s)).sort().pop();
  if(!id)return null;
  const dir=path.join(root,id);
  if(!(await fs.promises.lstat(dir)).isDirectory())throw Error();
  const sums=(await read(dir,"SHA256SUMS",4096)).toString().trim().split(/\r?\n/);
  let report;
  for(const name of ["report.json","report.txt"]){
    const bytes=await read(dir,name,32*1024*1024);
    if(sums.length!==2||!sums.includes(crypto.createHash("sha256").update(bytes).digest("hex")+"  "+name))throw Error();
    if(name==="report.json")report=JSON.parse(bytes);
  }
  if(report.report_id!==id||!Array.isArray(report.modules)||!report.system_checks||
    !Number.isFinite(Date.parse(report.generated_at)))throw Error();
  return {id,time:report.generated_at,status:report.overall_status,
    checks:Object.entries(report.system_checks).map(([name,value])=>({name,pass:value===true})),
    modules:report.modules.map(m=>({name:m.name,status:m.status,exit_code:m.exit_code,details:findings(m)}))};
}
async function failure(){
  try{
    await pool.query(`INSERT INTO sign_in_failures_hourly(bucket,failures)
      VALUES(date_trunc('hour',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',1)
      ON CONFLICT(bucket) DO UPDATE SET failures=sign_in_failures_hourly.failures+1`);
  }catch{console.warn("Sign-in counter unavailable")}
}
async function summary(req,res){
  res.set("Cache-Control","private, no-store");
  if(req.user?.role!=="admin")return res.sendStatus(403);
  const report=await latest(path.resolve(__dirname,"../../audit-reports")).catch(()=>false);
  const hours=await pool.query(`SELECT bucket,failures FROM sign_in_failures_hourly
    WHERE bucket >= (date_trunc('hour',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')-interval '23 hours'
    ORDER BY bucket DESC`).then(r=>r.rows).catch(()=>null);
  res.json({report,hours});
}
module.exports={latest,failure,summary};
