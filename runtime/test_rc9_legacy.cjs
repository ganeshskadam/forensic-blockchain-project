const test=require("node:test");
const assert=require("node:assert/strict");
const {list,record,validate,describe,save}=require("../backend/src/services/legacyReviews");
const user={user_id:3,session_version:2};
const row={evidence_id:"TEST",case_id:1,sha256_hash:"placeholder",storage_path:"private"};
const body={...describe(row,[]),action:"acknowledge",reason:"Test review only"};
const event={revision:"1",action:"acknowledge",fingerprint:body.token};
function fixture({admin=true,evidence=row,history=[],fail=false}={}){
  const calls=[];
  const client={release(){calls.push("release")},async query(sql,values){
    calls.push(sql);
    if(sql.includes("FROM users"))return {rows:admin?[user]:[]};
    if(sql.includes("FROM evidence"))return {rows:[evidence]};
    if(sql.includes("FROM legacy_review_events"))return {rows:history};
    if(sql.includes("INSERT")){
      assert.equal(values[5],3);
      if(fail)throw Error("write");
    }
  }};
  return {calls,connect:async()=>client};
}
test("legacy endpoints reject anonymous and non-admin users",async()=>{
  for(const fn of [list,record])for(const role of [null,"investigator","legal_staff","forensic_analyst"]){
    let status;
    await fn({user:{user_id:3,role}},{set(){},sendStatus(n){status=n}});
    assert.equal(status,403);
  }
});
test("requires a reason and defined action",()=>{
  assert.ok(validate(body));
  for(const change of [{reason:"        "},{reason:"a".repeat(501)},{action:"approve"},{revision:-1}])
    assert.ok(!validate({...body,...change}));
});
test("review response excludes raw storage path and invalid hash",()=>{
  assert.doesNotMatch(JSON.stringify(describe(row,[event])),/private|placeholder/);
});
test("new registration details invalidate an acknowledgement",()=>{
  assert.equal(describe(row,[event]).acknowledged,true);
  assert.equal(describe({...row,case_id:2},[event]).acknowledged,false);
});
test("acknowledge records authenticated actor and commits",async()=>{
  const db=fixture();
  await save(db,user,{...body,actor:55});
  assert.deepEqual(db.calls.slice(-2),["COMMIT","release"]);
});
test("reopen appends a review event",async()=>{
  const db=fixture({history:[event]});
  await save(db,user,{...body,revision:"1",action:"reopen"});
  assert.ok(db.calls.some(q=>q.includes("INSERT INTO legacy_review_events")));
});
test("rejects stale, duplicate and valid-hash records",async()=>{
  for(const evidence of [row,{...row,sha256_hash:"a".repeat(64)}]){
    const db=fixture({history:evidence===row?[event]:[],evidence});
    await assert.rejects(save(db,user,body),/stale/);
    assert.ok(!db.calls.some(q=>q.includes("INSERT")));
  }
});
test("session revocation or failed history write rolls back",async()=>{
  for(const opts of [{admin:false},{fail:true}]){
    const db=fixture(opts);
    await assert.rejects(save(db,user,body));
    assert.deepEqual(db.calls.slice(-2),["ROLLBACK","release"]);
  }
});
