const test=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const vm=require("node:vm");
const source=readFileSync("backend/src/scripts/syncBlockchain.js","utf8");
async function simulate({present=true,init=false,hash="abc",count=0}={}){
  let writes=0;
  const proc={env:{INIT_REPLICA:init?"yes":"no"}};
  const contract={
    getEvidence:async()=>{if(!present) throw Error("Evidence not found");return [hash]},
    registerEvidence:()=>{writes++;present=true},
    getTotalEvidenceCount:async()=>Number(present),
    getCustodyEventCount:async()=>count
  };
  const pool={query:async sql=>{
    assert.match(sql,/^\s*SELECT/i);
    return {rows:sql.includes("FROM evidence e")?[{evidence_id:"x",sha256_hash:"abc"}]:[]};
  },end:async()=>{}};
  const executeBlockchainTransaction=async fn=>{fn(0);return {tx:{hash:"h"},receipt:{blockNumber:1}}};
  await vm.runInNewContext(source,{require:name=>name==="../db"?pool:{contract,executeBlockchainTransaction},
    process:proc,console:{log(){},error(){}}});
  return [writes,proc.exitCode||0];
}
test("initial replay",async()=>assert.deepEqual(await simulate({present:false,init:true}),[1,0]));
test("no duplicate on restart",async()=>assert.deepEqual(await simulate(),[0,0]));
test("missing after import",async()=>assert.deepEqual(await simulate({present:false}),[0,1]));
test("wrong digest",async()=>assert.deepEqual(await simulate({hash:"bad"}),[0,1]));
test("extra custody",async()=>assert.deepEqual(await simulate({count:1}),[0,1]));
