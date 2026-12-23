const test=require("node:test"),assert=require("node:assert/strict");
const {findings}=require("../backend/src/services/auditFindings");
const {Console}=require("node:console");
const {Writable}=require("node:stream");
function sample(heading,object){
  let out="";
  const stream=new Writable({write(chunk,_,done){out+=chunk;done()}});
  const printer=new Console({stdout:stream,colorMode:false});
  printer.log("=== "+heading+" ===");
  printer.table(object);
  return out;
}
for(const [name,heading,key] of [
  ["Historical Evidence Integrity","SYSTEM PRESERVATION","physical_hashes_verified"],
  ["Custody Integrity","CUSTODY AUDIT SUMMARY","timestamps_different"],
  ["AI Analysis Consistency","AI CONSISTENCY AUDIT SUMMARY","missing_analysis_blocked"],
  ["Evidence Registration Journal","REGISTRATION JOURNAL SUMMARY","requires_review"],
  ["Custody Transaction Journal","CUSTODY JOURNAL SUMMARY","requires_review"]
])test("allowlisted counts for "+name,()=>{
  const stdout=sample(heading,{[key]:"3",secret:999})+"private output";
  const d=findings({name,stdout,exit_code:2,status:"REVIEW_REQUIRED"});
  assert.deepEqual(d.metrics,[{key,value:"3"}]);
  assert.equal(d.replay,false);
  assert.doesNotMatch(JSON.stringify(d),/secret|private output/);
  assert.deepEqual(findings({name,stdout:stdout+"\n"+stdout}).metrics,[]);
});
test("replay requires explicit journal confirmation",()=>{
  const m={name:"Custody Transaction Journal",status:"REVIEW_REQUIRED",exit_code:2,
    stdout:"REVIEW_REQUIRED: replica events verified, historical findings retained."};
  assert.equal(findings(m).replay,true);
  assert.equal(findings({...m,exit_code:1}).replay,false);
});
test("missing output and unknown classifications remain unavailable",()=>{
  const name="Historical Evidence Integrity";
  assert.deepEqual(findings({name}).metrics,[]);
  assert.deepEqual(findings({name,stdout:sample("CLASSIFICATION SUMMARY",{FULLY_VERIFIED:0,SECRET:10})}).classifications,[{key:"FULLY_VERIFIED",value:"0"}]);
});
