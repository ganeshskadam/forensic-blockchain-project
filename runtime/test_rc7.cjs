const test=require("node:test"),assert=require("node:assert/strict");
const helpers=import("../frontend/src/components/auditEvents.mjs");
test("repeat warnings count once per evidence ID without losing historical events",async()=>{
  const {auditView,label}=await helpers;
  const rows=["verify:tampered","verify:file_mismatch","verify:chain_unmatched","verify:integrity_match"]
    .map(action=>({action,evidence_id:"E1"}));
  const v=auditView(rows,"warning","",1);
  assert.equal(v.count,3);assert.equal(v.distinct,1);assert.equal(v.success,1);
  assert.notEqual(label(rows[1].action),label(rows[2].action));
  assert.equal(auditView(rows,"warning","chain not confirmed",1).count,1);
});
test("audit search and page boundaries",async()=>{
  const {auditView}=await helpers;
  const rows=Array.from({length:26},(_,log_id)=>({log_id,action:"preview"}));
  assert.equal(auditView(rows,"preview","",2).records[0].log_id,25);
  assert.equal(auditView(rows,"preview","25",2).current,1);
  assert.equal(auditView(rows,"match","",1).count,0);
});
