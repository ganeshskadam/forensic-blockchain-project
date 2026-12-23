const test=require("node:test"),a=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
let writes=[],changed=1;
const client={async query(sql,args){writes.push([sql,args]);return {rowCount:changed}},release(){}};
require.cache[require.resolve("../backend/src/db")]={loaded:true,exports:{connect:async()=>client,query:client.query}};
const {latest,failure,summary}=require("../backend/src/services/reviewSummary");
const {priority}=require("../backend/src/controllers/workspace");
test("audit summary validates both files and excludes raw output",async t=>{
  const root=fs.mkdtempSync(path.join(require("os").tmpdir(),"audit-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  a.equal(await latest(root),null);
  const id="FORENSIC-AUDIT-2026-12-22T17-05-15-162Z-aa9c9cbc",dir=path.join(root,id);
  fs.mkdirSync(dir);
  const json=JSON.stringify({report_id:id,generated_at:new Date(),overall_status:"REVIEW_REQUIRED",
    system_checks:{counts:true},modules:[{name:"demo",status:"REVIEW_REQUIRED",stdout:"secret"}]});
  const sums=[["report.json",json],["report.txt","secret"]].map(([name,data])=>{
    fs.writeFileSync(path.join(dir,name),data);
    return crypto.createHash("sha256").update(data).digest("hex")+"  "+name;
  });
  fs.writeFileSync(path.join(dir,"SHA256SUMS"),sums.join("\n"));
  const record=await latest(root);
  a.equal(record.status,"REVIEW_REQUIRED");a.ok(!JSON.stringify(record).includes("secret"));
  fs.appendFileSync(path.join(dir,"report.txt"),"changed");
  await a.rejects(latest(root));
  fs.unlinkSync(path.join(dir,"report.txt"));fs.symlinkSync("report.json",path.join(dir,"report.txt"));
  await a.rejects(latest(root));
});
test("admin-only summary and anonymous hourly counters",async()=>{
  a.equal(await summary({user:{role:"investigator"}},{set(){},sendStatus:n=>n}),403);
  writes=[];await failure();a.equal(writes.length,1);a.equal(writes[0][1],undefined);
  a.match(writes[0][0],/ON CONFLICT/);
});
test("priority changes require admin, known levels and current state",async()=>{
  async function call(role,value){
    writes=[];
    const res={status(n){this.code=n;return this},json(){}};
    await priority({params:{id:1},user:{user_id:3,role},body:{priority:value,previous:"normal"}},res);
    return res.code;
  }
  a.equal(await call("investigator","high"),403);
  a.equal(await call("admin","unlisted"),400);
  a.equal(await call("admin","urgent"),200);
  a.ok(writes.some(([sql])=>sql.includes("workspace_events")));
  changed=0;a.equal(await call("admin","high"),409);a.equal(writes.at(-1)[0],"ROLLBACK");
});
