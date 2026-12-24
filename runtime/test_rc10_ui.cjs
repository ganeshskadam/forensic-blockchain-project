const test=require("node:test");
const assert=require("node:assert/strict");
const finder=import("../frontend/src/components/quickMatches.mjs");
const data={cases:[{case_id:2,title:"Lab report",case_number:"ABC-2"}],rows:[
  {case_id:2,file_name:"phone image.jpg",evidence_id:"A/B",sha256_hash:"a".repeat(64)},
  {case_id:2,file_name:"camera.png",evidence_id:"B",blockchain_tx_hash:"0x123abc"}
]};
test("quick search combines case and filename terms",async()=>{
  const {quickMatches}=await finder;
  assert.deepEqual(quickMatches(data," LAB  Phone ").rows,[data.rows[0]]);
  assert.equal(quickMatches(data,"abc-2").cases.length,1);
});
test("quick search handles identifiers, digests and transactions",async()=>{
  const {quickMatches}=await finder;
  for(const q of ["a/b","aaaaaa","0x123ABC"])assert.equal(quickMatches(data,q).rows.length,1);
});
test("search results use only records supplied to this view",async()=>{
  const {quickMatches}=await finder;
  assert.deepEqual(quickMatches(null,""),{cases:[],rows:[]});
  assert.deepEqual(quickMatches({cases:[],rows:[]},"camera"),{cases:[],rows:[]});
  assert.deepEqual(quickMatches(data,"   "),data);
});
