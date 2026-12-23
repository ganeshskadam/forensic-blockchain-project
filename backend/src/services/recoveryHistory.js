const fs = require("node:fs/promises");
const {constants} = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {isDeepStrictEqual} = require("node:util");

function requireValid(ok) {
  if (!ok) throw Error("Unavailable recovery record");
}

async function checkedFile(file, limit) {
  requireValid(await fs.realpath(file) === file);
  const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    requireValid(stat.isFile() && stat.nlink === 1 && stat.size <= limit);
    const data = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < data.length) {
      const {bytesRead} = await handle.read(data, offset, data.length-offset, offset);
      requireValid(bytesRead);
      offset += bytesRead;
    }
    const after = await handle.stat();
    requireValid(after.size === stat.size && after.ctimeMs === stat.ctimeMs);
    return data;
  } finally { await handle.close(); }
}

async function inspect(file, hash, size) {
  try {
    const bytes = await checkedFile(file, 32*1024*1024);
    return {size:bytes.length===size, hash:createHash("sha256").update(bytes).digest("hex")===hash};
  } catch { return null; }
}

async function load(base, db, includeDigests=false) {
  const root = path.join(base,"quarantine");
  let names;
  try { names = await fs.readdir(root); }
  catch (e) { if(e.code==="ENOENT") return []; throw e; }
  requireValid(await fs.realpath(root)===root);
  const folders = names.filter(n=>/^rc9-[a-f0-9]{16}$/.test(n));
  requireValid(folders.length<=20);
  if (!folders.length) return [];
  const ids = ["EV005","screenshot"];
  const {rows} = await db.query("SELECT evidence_id, storage_path, sha256_hash, file_size_bytes FROM evidence WHERE evidence_id = ANY($1::text[])",[ids]);
  const results = [];
  for(const folder of folders) {
    const dir = path.join(root,folder);
    try {
      const log = await checkedFile(path.join(dir,"history.jsonl"),65536);
      const entries = log.toString("utf8").trim().split("\n").map(line=>JSON.parse(line));
      const [first,last] = entries;
      requireValid(entries.length===2 && first.status==="prepared" && last.status==="copy_verified"
        && Number.isSafeInteger(first.admin) && first.admin>0 && first.admin===last.admin
        && first.backup===last.backup && Date.parse(first.utc)<=Date.parse(last.utc)
        && Array.isArray(first.records) && first.records.length>=1 && first.records.length<=2
        && isDeepStrictEqual(first.records,last.records));
      const files = [];
      for(const r of last.records) {
        const id = r.evidence_id;
        requireValid(ids.includes(id) && !files.some(f=>f.id===id)
          && [r.before,r.registered].every(h=>typeof h==="string" && /^[a-f0-9]{64}$/.test(h))
          && [r.before_bytes,r.registered_bytes].every(n=>Number.isSafeInteger(n)&&n>=0));
        const matches = rows.filter(row=>row.evidence_id===id);
        const row = matches[0];
        const linked = matches.length===1 && row.storage_path===r.path &&
          typeof r.path==="string" && /^uploads\/evidence\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(r.path)
          && row.sha256_hash?.toLowerCase()===r.registered && String(row.file_size_bytes)===String(r.registered_bytes);
        files.push({id,before:r.before_bytes,registered:r.registered_bytes,
          ...(includeDigests?{beforeHash:r.before,registeredHash:r.registered}:{}),
          quarantine:await inspect(path.join(dir,id),r.before,r.before_bytes),
          current:linked ? await inspect(path.join(base,r.path),r.registered,r.registered_bytes) : null});
      }
      results.push({admin:last.admin,time:new Date(last.utc).toISOString(),files});
    } catch { results.push({unavailable:true}); }
  }
  return results.sort((a,b)=>(b.time||"").localeCompare(a.time||""));
}

async function history(req,res) {
  res.set("Cache-Control","private, no-store");
  if(req.user?.role!=="admin")return res.sendStatus(403);
  try {
    const runs = await load(path.resolve(__dirname,"../.."),require("../db"));
    res.json({runs,checked:new Date().toISOString()});
  } catch {res.sendStatus(503);}
}
module.exports = {load,history};
