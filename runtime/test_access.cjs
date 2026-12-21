const test=require("node:test");
const assert=require("node:assert/strict");
const db=require.resolve("../backend/src/db");
let rows=[];
require.cache[db]={exports:{query:async()=>rows.shift()}};
const {requireCaseAccess}=require("../backend/src/middleware/caseAccessMiddleware");
async function check(data,role="investigator"){
  rows=data;
  let result;
  const res={status(n){result=n;return this},json(){}};
  await requireCaseAccess({user:{role,user_id:7},params:{id:"x"},body:{case_id:99}},res,()=>{result=200});
  return result;
}
const evidence={rowCount:1,rows:[{case_id:2}]};
test("unassigned investigator denied",async()=>assert.equal(await check([evidence,{rows:[]}]),403));
test("assigned investigator allowed",async()=>assert.equal(await check([evidence,{rows:[{}]}]),200));
test("unknown id rejected",async()=>assert.equal(await check([{rowCount:0}]),404));
test("admin allowed",async()=>assert.equal(await check([],"admin"),200));
