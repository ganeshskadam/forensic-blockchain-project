const test=require("node:test"),a=require("node:assert/strict");
const {handlers,target,classify}=require("../backend/src/services/batch121");
const hash="a".repeat(64),row={evidence_id:"sample / 1",sha256_hash:hash,storage_path:"private"};
const req={user:{role:"admin",user_id:3},body:{id:row.evidence_id,target}};
function response(){return {code:200,set(){return this},sendStatus(n){this.code=n},status(n){this.code=n;return this},json(x){this.data=x}}}
test("invalid legacy, digest conflicts and newer versions are excluded",()=>{
 for(const n of [10,11,18])a.equal(classify({...row,sha256_hash:"a".repeat(n)}).state,"invalid");
 for(const version of ["2.12.0","3.0.0","other"])a.equal(classify({...row,engine_version:version}).state,"protected");
 for(const version of [null,"2.9.0","2.10.0"])a.equal(classify({...row,engine_version:version}).state,"pending");
 a.equal(classify({...row,analyzed_sha256:"b".repeat(64)}).state,"conflict");
 a.equal(classify({...row,engine_version:target}).state,"conflict");
});
test("non-admin denied before database access",async()=>{
 const h=handlers(null,null);
 for(const action of [h.plan,h.run]){
  const res=response();await action({...req,user:{role:"investigator"}},res);a.equal(res.code,403);
 }
});
test("preview hides paths and hashes",async()=>{
 const res=response();await handlers({query:async()=>({rows:[row]})}).plan(req,res);
 a.deepEqual(res.data,{target,rows:[{id:row.evidence_id,state:"pending"}]});
});
test("server rechecks eligibility and skips duplicate requests",async()=>{
 let calls=0;
 const engine={async analyzeEvidence(...args){
  a.deepEqual(args,[row.evidence_id,"private","manual_reanalysis",3,true]);calls++;
  return {saved:{engine_version:target,analysis_id:55}};
 }};
 const h=handlers({query:async()=>({rows:[calls?{...row,engine_version:target,analyzed_sha256:hash}:row]})},()=>engine);
 for(const state of ["saved","current"]){
  const res=response();await h.run(req,res);a.equal(res.data.state,state);
 }
 a.equal(calls,1);
});
test("concurrent batch request refused",async()=>{
 const h=handlers({query:async()=>({rows:[]})},()=>({}));
 const one=response(),two=response();
 await Promise.all([h.run(req,one),h.run(req,two)]);
 a.equal(one.code,404);a.equal(two.code,429);
});
test("pause after current file and resume pending items",async()=>{
 const {processQueue}=await import("../frontend/src/components/queue121.mjs");
 const rows=["invalid","current","pending","pending"].map((state,id)=>({id,state}));
 let stop=false;const seen=[];
 async function processOne(x){seen.push(x.id);await Promise.resolve();x.state="saved";stop=true}
 await processQueue(rows,()=>stop,processOne);a.deepEqual(seen,[2]);
 stop=false;await processQueue(rows,()=>stop,processOne);a.deepEqual(seen,[2,3]);
});
