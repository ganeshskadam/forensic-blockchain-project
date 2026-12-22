const test = require("node:test");
const assert = require("node:assert/strict");
const annotate = require("../backend/src/services/custodyReferences");
test("legacy names have a separate display suggestion",async()=>{
  const {suggestedName} = await import("../frontend/src/components/filename.mjs");
  for (const name of ["Generate_a_–_second.mp4","परीक्षण.jpg","évidence.png"]) {
    assert.equal(suggestedName(Buffer.from(name).toString("latin1")),name);
    assert.equal(suggestedName(name),null);
  }
  assert.equal(suggestedName(Buffer.from("a\u202eb").toString("latin1")),null);
});
test("custody labels require exact record identity and prior reference",async()=>{
  const transaction="0x"+"1".repeat(64), replay_tx="0x"+"2".repeat(64);
  const r={kind:"custody",evidence_id:"demo",custody_id:1,prior_tx:transaction,replay_tx};
  const run=async records=>{
    const event={id:1,transaction};
    await annotate([{evidence_id:"demo",custody:[event]}],async()=>JSON.stringify({mode:"LOCAL_REPLICA",records}));
    return event;
  };
  assert.equal((await run([r])).replicaTx,replay_tx);
  assert.equal((await run([r,r])).reference,"review");
  assert.equal((await run([{...r,prior_tx:replay_tx}])).reference,"review");
  assert.equal((await run([{...r,evidence_id:"other"}])).reference,"unlisted");
  assert.equal((await run(null)).reference,undefined);
});
test("multipart upload preserves UTF-8 names in temporary storage",async t=>{
  const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
  const {Readable}=require("node:stream");
  const upload=require("../backend/src/middleware/uploadMiddleware");
  const cwd=process.cwd(), tmp=fs.mkdtempSync(path.join(os.tmpdir(),"name-test-"));
  t.after(()=>{process.chdir(cwd);fs.rmSync(tmp,{recursive:true,force:true});});
  process.chdir(tmp);
  fs.mkdirSync("uploads/evidence",{recursive:true});
  const name="परीक्षण–évidence.txt";
  const body=Buffer.from('--demo\r\nContent-Disposition: form-data; name="evidence"; filename="'+name+'"\r\nContent-Type: text/plain\r\n\r\nsample\r\n--demo--\r\n');
  const request=Readable.from([body]);
  request.headers={"content-type":"multipart/form-data; boundary=demo","content-length":String(body.length)};
  await new Promise((resolve,reject)=>upload.single("evidence")(request,{},err=>err?reject(err):resolve()));
  assert.equal(request.file.originalname,name);
  assert.equal(fs.readFileSync(request.file.path,"utf8"),"sample");
});
