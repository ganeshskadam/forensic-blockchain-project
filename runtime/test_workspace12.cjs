const test=require('node:test');
const assert=require('node:assert/strict');
const helpers=import('../frontend/src/components/workspace12.mjs');
const base={file_name:'test sample.mov',sha256_hash:'a'.repeat(64),ai_result:'NO_OBVIOUS_ISSUES_DETECTED'};
test('Exact ID comes first without reordering source records',async()=>{
 const {choices}=await helpers;
 const rows=['ev-10','ev-1','ev-2'].map(evidence_id=>({...base,evidence_id}));
 assert.deepEqual(choices(rows,'EV-1').map(x=>x.evidence_id),['ev-1','ev-10']);
 assert.equal(rows[0].evidence_id,'ev-10');
 assert.equal(choices(rows,'test mov').length,3);
});
test('Overlapping invalid and pending counts stay visible',async()=>{
 const {reviewState,queueCounts}=await helpers;
 const missing={...base,ai_result:null},bad={...missing,sha256_hash:'bad'};
 assert.deepEqual([base,missing,bad].map(reviewState),['Screened','Pending','Invalid hash']);
 const counts=Object.fromEntries(queueCounts([base,missing,bad]).map(x=>[x.mode,x.count]));
 assert.equal(counts.pending,2);
 assert.equal(counts.invalid,1);
});
test('Case search combines number and title within authorized list',async()=>{
 const {caseChoices}=await helpers;
 const rows=[{case_number:'CASE-123',title:'Device review'}];
 assert.deepEqual(caseChoices(rows,'DEVICE 123'),rows);
 assert.deepEqual(caseChoices(rows,'DEVICE 124'),[]);
});
