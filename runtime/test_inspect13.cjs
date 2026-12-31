const test=require("node:test"),assert=require("node:assert/strict");
const hash="a".repeat(64);
const mod=import("../frontend/src/components/inspect13.mjs");
const points=(...values)=>({analyzed_sha256:hash,expert_rules:{review_points:values.map(where=>({where}))}});
test("Coverage partitions saved, legacy, missing and blocked records",async()=>{
 const {bucket,buckets}=await mod;
 const {filterRegistry}=await import("../frontend/src/components/registry.mjs");
 const good={ai_result:"OK",sha256_hash:hash,ai_details:{engine_version:"2.11.0"}};
 const rows=[good,{...good,ai_details:null},{sha256_hash:hash},{...good,sha256_hash:"test"},{}];
 assert.deepEqual(rows.map(bucket),["v13","prior13","waiting13","blocked13","blocked13"]);
 assert.deepEqual(buckets.map(([mode])=>filterRegistry(rows,[],{mode}).length),[1,1,1,2]);
});
test("Audio pairs, intervals and track offsets remain distinct",async()=>{
 const {markers}=await mod;
 assert.deepEqual(markers(points("1.90 s ↔ 5.10 s","0.20–1.20 s","Near 2.50 s","Track frame 5 · 0.250 s"),hash,false).map(x=>x.t),[.2,1.9,2.5,5.1]);
});
test("Video ignores window numbering and audio markers",async()=>{
 const {markers}=await mod;
 const r=points("Window 4.00 s · frames 1–30","Track frame 31 · 1.000 s","2.00 s","Track frame 42");
 assert.deepEqual(markers(r,hash,true).map(x=>x.t),[1]);
 assert.deepEqual(markers(r,"b".repeat(64),true),[]);
 assert.deepEqual(markers(r,undefined,true),[]);
});
