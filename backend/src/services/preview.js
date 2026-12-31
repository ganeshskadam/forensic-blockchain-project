const fs=require("node:fs");
const crypto=require("node:crypto");
const db=require("../db");
const {safeEvidencePath}=require("../utils/evidencePath");
const path=require("node:path");
const {execFile}=require("node:child_process");
const root=path.resolve(__dirname,"../../..");
const limit=32*1024*1024;
let active=0;
async function media(bytes,ext,label,page){
  const dir=await fs.promises.mkdtemp(path.join(require("node:os").tmpdir(),"preview-"));
  try{
    return await new Promise(resolve=>{
      const child=execFile(path.join(root,"forensic-ai/bin/python3"),
        ["-I",path.join(root,"ai-engine/preview_media.py"),ext,label,String(page)],
        {cwd:dir,timeout:18000,killSignal:"SIGKILL",maxBuffer:6*1024*1024,
         env:{PATH:"/usr/bin:/bin",HOME:dir,TMPDIR:dir,LANG:"C.UTF-8"}},
        (error,out)=>{
          if(error)return resolve(error.code==="ENOENT"?{missing:true}:null);
          try{resolve(JSON.parse(out))}catch{resolve(null)}
        });
      child.stdin.on("error",()=>{});
      child.stdin.end(bytes);
    });
  }finally{await fs.promises.rm(dir,{recursive:true,force:true})}
}
function render(bytes,name){
  if(/\.(txt|log|csv|json)$/i.test(name)&&!bytes.includes(0)){
    const text=new TextDecoder("utf8",{fatal:true}).decode(bytes);
    return {mime:"text/plain",content:text.slice(0,8000),truncated:text.length>8000};
  }
  return null;
}
async function preview(req,res){
  res.set("Cache-Control","private, no-store");
  if(active>=2)return res.status(503).json({error:"Preview busy. Try again shortly."});
  active++;
  const args=[req.params.id,req.user.user_id];
  const scope=`FROM evidence e JOIN users u ON u.user_id=$2
    WHERE e.evidence_id=$1 AND u.disabled_at IS NULL AND
    (u.role='admin' OR (u.role='investigator' AND EXISTS
    (SELECT 1 FROM case_assignments a WHERE a.case_id=e.case_id AND a.user_id=u.user_id)))`;
  try{
    const {rows:[item]}=await db.query("SELECT e.case_id,e.file_name,e.sha256_hash,e.storage_path,e.file_size_bytes "+scope,args);
    if(!item)return res.sendStatus(404);
    if(!/^[a-f0-9]{64}$/i.test(item.sha256_hash))return res.status(409).json({error:"Invalid registered hash."});
    const file=await fs.promises.open(safeEvidencePath(item.storage_path),fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
    let bytes;
    try{
      const stat=await file.stat();
      if(!stat.isFile()||stat.nlink!==1||stat.size>limit)return res.status(413).json({error:"Preview requires a regular file up to 32 MiB."});
      if(item.file_size_bytes==null||stat.size!==Number(item.file_size_bytes))throw Error();
      bytes=Buffer.alloc(stat.size);
      for(let pos=0;pos<bytes.length;){
        const {bytesRead}=await file.read(bytes,pos,bytes.length-pos,pos);
        if(!bytesRead)throw Error();
        pos+=bytesRead;
      }
      if((await file.stat()).size!==bytes.length)throw Error();
    }finally{await file.close()}
    if(crypto.createHash("sha256").update(bytes).digest("hex")!==item.sha256_hash.toLowerCase())
      return res.status(409).json({error:"File hash mismatch. Preview blocked."});
    const ext=path.extname(item.file_name).slice(1).toLowerCase();
    const label="User "+args[1]+" | "+String(args[0]).replace(/[^a-z0-9_. -]/gi,"?").slice(0,32)+" | "+new Date().toISOString().slice(0,19)+"Z";
    const mediaTypes=["jpg","jpeg","png","webp","heic","heif","pdf","mov","mp4","wav","mp3","m4a","aac","flac","ogg","opus","docx","xlsx","pptx"];
    const rawPage=req.query?.page??"1";
    if(typeof rawPage!=="string"||!/^[1-9][0-9]{0,5}$/.test(rawPage)||(ext!=="pdf"&&rawPage!=="1"))
      return res.status(400).json({error:"Invalid page number."});
    const page=Number(rawPage);
    const supported=mediaTypes.includes(ext);
    if(!supported&&!["txt","log","json","csv"].includes(ext))
      return res.status(415).json({error:"This file extension has no preview. Original withheld."});
    const payload=supported ? await media(bytes,ext,label,page) : render(bytes,item.file_name);
    if(payload?.missing)return res.status(503).json({error:"Preview dependency missing. Check Pillow, pillow-heif, FFmpeg and Poppler."});
    if(!payload)return res.status(415).json({error:"Preview conversion failed for this supported format. Original withheld."});
    if(payload.mime==="text/plain")payload.format=ext;
    if(["audio/mpeg","video/mp4"].includes(payload.mime))payload.verifiedHash=item.sha256_hash;
    if(payload.imageInfo)payload.imageInfo.verifiedHash=item.sha256_hash;
    payload.label=label;
    payload.previewVersion=3;
    const logged=await db.query("INSERT INTO access_logs(evidence_id,accessed_by,action,ip_address) SELECT e.evidence_id,u.user_id,'preview',$7 "+scope+
      " AND e.sha256_hash=$3 AND e.storage_path=$4 AND u.session_version=$5 AND e.case_id IS NOT DISTINCT FROM $6",
      [...args,item.sha256_hash,item.storage_path,req.user.session_version,item.case_id,req.ip||null]);
    if(!logged.rowCount)return res.sendStatus(403);
    return res.json(payload);
  }catch{return res.status(409).json({error:"Cannot verify or preview this file. Check integrity and access."})}
  finally{active--}
}
async function history(req,res){
  res.set("Cache-Control","private, no-store");
  if(req.user?.role!=="admin")return res.sendStatus(403);
  try{
    const {rows}=await db.query(`SELECT l.accessed_by,l.accessed_at,u.full_name
      FROM access_logs l LEFT JOIN users u ON u.user_id=l.accessed_by
      JOIN users actor ON actor.user_id=$2 AND actor.role='admin'
        AND actor.disabled_at IS NULL AND actor.session_version=$3
      WHERE l.evidence_id=$1 AND l.action='preview'
      ORDER BY l.accessed_at DESC,l.log_id DESC LIMIT 25`,
      [req.params.id,req.user.user_id,req.user.session_version]);
    return res.json(rows);
  }catch{return res.sendStatus(500)}
}
module.exports={preview,render,history};
