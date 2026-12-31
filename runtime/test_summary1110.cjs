const test=require("node:test"),assert=require("node:assert/strict");
const mod=import("../frontend/src/components/conclusion.mjs");
const item={sha256_hash:"a".repeat(64)};
const rules={version:"rules-1.8",category:"video",status:"NO_RULE_FLAGS",coverage_status:"CHECKS_COMPLETED",metrics:{"Continuous video frames":150,"Still intervals":5}};
const row={engine_version:"2.6.0",analyzed_sha256:item.sha256_hash,ai_result:"NO_OBVIOUS_ISSUES_DETECTED",risk:"LOW",score:"0",expert_rules:rules};
test("103 static intervals are observations",async()=>{
 const s=(await mod).conclusion(item,[row]);
 assert.match(s.heading,/No review/);
 assert.match(s.observations.join(),/5 near-static/);
});
test("104 generation declaration with zero risk",async()=>{
 const s=(await mod).conclusion(item,[{...row,expert_rules:{...rules,findings:[{code:"GENERATION_C2PA_CREATED",review:true}]}}]);
 assert.match(s.origin,/generation · unverified/);
 assert.equal(s.structural,"LOW · 0/100");
 assert.equal(s.heading,"Review required");
});
test("legacy hash missing",async()=>{
 const s=(await mod).conclusion(item,[{ai_result:row.ai_result}]);
 assert.match(s.heading,/Limited/);
 assert.match(s.hash,/No usable/);
});
test("mismatch takes priority",async()=>{
 assert.equal((await mod).conclusion({sha256_hash:"b".repeat(64)},[row]).heading,"Check evidence integrity");
});
test("different versions with matching hash",async()=>{
 assert.match((await mod).conclusion(item,[row,{...row,engine_version:"2.5.0"}]).comparison,/versions differ/);
});
test("partial coverage",async()=>{
 assert.equal((await mod).conclusion(item,[{...row,expert_rules:{...rules,coverage_status:"PARTIAL"}}]).coverage,"Partial");
});
test("empty history",async()=>assert.equal((await mod).conclusion(item,[]),null));
