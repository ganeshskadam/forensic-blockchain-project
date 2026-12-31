const test=require('node:test');
const assert=require('node:assert/strict');
test('Rule filters keep missing reports separate and respect case scope',async()=>{
 const {filterRegistry}=await import('../frontend/src/components/registry.mjs');
 const row=(id,status,origin)=>({evidence_id:id,case_id:id,file_name:id+'.jpg',
   ai_details:{forensic_analysis:{expert_rules:{status,origin}}}});
 const rows=[row('1','INCONCLUSIVE'),row('2','REVIEW_REQUIRED','AI_GENERATION_METADATA_FOUND'),
   row('3','NO_RULE_FLAGS'),{evidence_id:'4',file_name:'old.jpg'}];
 const ids=opts=>filterRegistry(rows,[],opts).map(x=>x.evidence_id).sort();
 assert.deepEqual(ids({mode:'generation'}),['2']);
 assert.deepEqual(ids({mode:'rules'}),['1','2']);
 assert.deepEqual(ids({caseId:'1',mode:'generation'}),[]);
 assert.deepEqual(ids({query:'generation metadata'}),['2']);
});
