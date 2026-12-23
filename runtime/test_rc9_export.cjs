const test=require("node:test");
const assert=require("node:assert/strict");
const {render,pack,download}=require("../backend/src/services/recoveryReport");
const sample={actor:3,time:new Date().toISOString(),
  audit:{id:"FORENSIC-AUDIT-example",time:new Date().toISOString(),status:"REVIEW_REQUIRED",
    checks:[{pass:true}],modules:[{name:"Historical Evidence Integrity",status:"REVIEW_REQUIRED",
      details:{metrics:[{key:"physical_hashes_verified",value:"82"}],classifications:[],guide:"Review original receipts."}}]},
  runs:[{time:"2026-12-23",admin:3,files:[{id:"EV005",before:50,registered:36,beforeHash:"a".repeat(64),registeredHash:"b".repeat(64),quarantine:{size:true,hash:true},current:null}]}],
  legacy:[{id:"EV001",caseId:1,acknowledged:true,history:[{occurred_at:new Date(),actor:3,action:"acknowledge",sameRecord:true,reason:"Synthetic note only."}]}]};
test("reject anonymous and non-admin report requests",async()=>{
  for(const user of [null,{role:"investigator",user_id:3}]){
    assert.equal(await download({user},{set(){},sendStatus:n=>n}),403);
  }
});
test("reject short archive passwords",async()=>{
  assert.equal(await download({user:{role:"admin",user_id:3},body:{password:"short"}},{set(){},sendStatus:n=>n}),400);
});
test("multi-page PDF and encrypted ZIP with checksum",async()=>{
  const pdf=await render(sample);
  assert.ok(pdf.toString("ascii",0,5)==="%PDF-");
  const zip=await pack(pdf,"example test password");
  assert.ok(zip.includes("recovery.pdf")&&zip.includes("SHA256SUMS"));
  assert.equal(zip.readUInt16LE(6)&1,1);
  assert.equal(zip.readUInt16LE(8),99);
  assert.ok(!zip.includes("%PDF-"));
});
test("incomplete histories and empty review sets render",async()=>{
  const pdf=await render({...sample,runs:[{unavailable:true}],legacy:[]});
  assert.ok(pdf.length>1000);
});
