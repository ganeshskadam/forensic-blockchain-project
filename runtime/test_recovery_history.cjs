const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const hash=s=>require("node:crypto").createHash("sha256").update(s).digest("hex");
const {history,load}=require("../backend/src/services/recoveryHistory");
function fixture(t){
  const base=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"recovery-")));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const dir=path.join(base,"quarantine/rc9-1234567890abcdef");
  const rel="uploads/evidence/test.txt",file=path.join(base,rel);
  fs.mkdirSync(dir,{recursive:true});
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,"new");
  fs.writeFileSync(path.join(dir,"EV005"),"old");
  const r={evidence_id:"EV005",path:rel,before:hash("old"),before_bytes:3,registered:hash("new"),registered_bytes:3};
  const log=path.join(dir,"history.jsonl");
  fs.writeFileSync(log,["prepared","copy_verified"].map(status=>JSON.stringify({status,admin:3,backup:"private",utc:new Date().toISOString(),records:[r]})).join("\n"));
  const row={evidence_id:"EV005",storage_path:rel,sha256_hash:r.registered,file_size_bytes:"3"};
  return {file,log,row,run:async()=> (await load(base,{query:async()=>({rows:[row]})}))[0]};
}
test("non-admin requests denied",async()=>{
  for(const user of [null,{role:"investigator"},{role:"legal_staff"},{role:"forensic_analyst"}])
    assert.equal(await history({user},{set(){},sendStatus:n=>n}),403);
});
test("both copies verified without disclosing paths or digests",async t=>{
  const {run,row}=fixture(t),out=await run();
  for(const key of ["current","quarantine"])assert.deepEqual(out.files[0][key],{size:true,hash:true});
  for(const text of ["private",row.storage_path,row.sha256_hash])assert.ok(!JSON.stringify(out).includes(text));
});
test("same size mismatch detected",async t=>{
  const {file,run}=fixture(t);
  fs.writeFileSync(file,"bad");
  assert.deepEqual((await run()).files[0].current,{size:true,hash:false});
});
test("missing files and symlinks unavailable",async t=>{
  const {file,log,run}=fixture(t);
  fs.unlinkSync(file);
  assert.equal((await run()).files[0].current,null);
  fs.symlinkSync(log,file);
  assert.equal((await run()).files[0].current,null);
});
test("changed registration prevents verification",async t=>{
  const {row,run}=fixture(t);
  row.sha256_hash=hash("bad");
  assert.equal((await run()).files[0].current,null);
});
test("partial log requires offline review",async t=>{
  const {log,run}=fixture(t);
  fs.writeFileSync(log,fs.readFileSync(log,"utf8").split("\n")[0]);
  assert.deepEqual(await run(),{unavailable:true});
});
