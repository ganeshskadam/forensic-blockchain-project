const test=require("node:test");
const assert=require("node:assert/strict");
const {findings}=require("../backend/src/services/auditFindings");
const stdout="=== CLASSIFICATION SUMMARY ===\n│ FULLY_VERIFIED │ 1 │\n│ REVIEW │ 79 │\n│ TIMESTAMP_REVIEW │ 2 │\n│ PRIVATE │ 50 │";
test("custody reviews appear only for custody",()=>{
  const rows=name=>findings({name,stdout}).classifications.map(x=>x.key);
  assert.deepEqual(rows("Custody Integrity"),["FULLY_VERIFIED","REVIEW","TIMESTAMP_REVIEW"]);
  assert.deepEqual(rows("Historical Evidence Integrity"),["FULLY_VERIFIED"]);
});
test("receipt counts stay separate and absent data stays absent",async()=>{
  const {overview}=await import("../frontend/src/components/auditOverview.mjs");
  const metrics=Object.entries({database_evidence:85,current_receipts_verified:85,original_receipts_verified:1,physical_hashes_verified:86}).map(([key,value])=>({key,value}));
  const out=overview([{name:"Historical Evidence Integrity",details:{metrics,classifications:[]}}]);
  assert.deepEqual(out.map(s=>s.items.map(i=>i.value)),[["85 / 85"],["1 / 85"]]);
  assert.deepEqual(overview([{details:null}]),[]);
});
test("blocked and eligible counts include explicit zeros",async()=>{
  const {overview}=await import("../frontend/src/components/auditOverview.mjs");
  const metrics=[{key:"missing_analysis_eligible",value:"0"},{key:"missing_analysis_blocked",value:"2"}];
  const [section]=overview([{name:"AI Analysis Consistency",details:{metrics,classifications:[]}}]);
  assert.deepEqual(section.items.map(i=>i.value),["0","2"]);
});
