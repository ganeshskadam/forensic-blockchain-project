const test=require("node:test"),assert=require("node:assert/strict");
const queries=[];
let user,fail,tokenRows;
const db=require.resolve("../backend/src/db");
const client={
  async query(sql,args){
    queries.push([sql,args]);
    if(sql.includes("FOR UPDATE")) return {rows:[user]};
    if(sql.includes("workspace_events")&&fail) throw Error();
    if(sql.includes("DELETE"))return {rows:[{user_id:9}],rowCount:1};
    if(sql.startsWith("UPDATE cases"))return {rowCount:0};
    return {rows:tokenRows||[],rowCount:1};
  },release(){}
};
require.cache[db]={loaded:true,exports:{connect:async()=>client,query:client.query}};
const w=require("../backend/src/controllers/workspace");
async function call(fn,params={},body={},role="admin"){
  queries.length=0;
  const res={code:200,status(n){this.code=n;return this},json(data){this.data=data}};
  await fn({user:{user_id:3,role},params,body},res);
  return res.code;
}
test("combined search supports case title, hash and screening state",async()=>{
  const {filterRegistry}=await import("../frontend/src/components/registry.mjs");
  const a={case_id:2,file_name:"test.txt",sha256_hash:"a".repeat(64),evidence_id:"EV01",ai_result:"OK"};
  const b={case_id:3,file_name:"sample",sha256_hash:"bad"};
  const rows=[a,b];
  assert.deepEqual(filterRegistry(rows,[{case_id:2,title:"Sunset"}],{query:"SUNSET test ev01 aaa",mode:"screened",caseId:"2"}),[a]);
  assert.deepEqual(filterRegistry(rows,[],{mode:"invalid"}),[b]);
  assert.deepEqual(filterRegistry(rows,[],{mode:"pending",caseId:"2"}),[]);
  assert.deepEqual(filterRegistry(rows,[],{order:"old"}),[b,a]);
  assert.equal(rows[0],a);
});
test("account and membership routes enforce admin middleware",()=>{
  for(const name of ["auth","caseAssignment"]){
    const router=require("../backend/src/routes/"+name+"Routes");
    for(const {route} of router.stack){
      if(name==="auth"&&!route.path.includes("access"))continue;
      assert.equal(route.stack[0].handle,require("../backend/src/middleware/authMiddleware").verifyToken);
      for(const role of ["legal_staff","investigator","forensic_analyst"]){
        const res={status(n){this.code=n;return this},json(){}};
        route.stack[1].handle({user:{role}},res,()=>assert.fail());
        assert.equal(res.code,403);
      }
    }
  }
});
test("cannot deactivate self or another administrator",async()=>{
  user={role:"admin"};
  for(const id of [3,5])assert.equal(await call(w.account,{id},{active:false,version:0}),403);
});
test("disable revokes assignments and records the action in one transaction",async()=>{
  user={role:"investigator",session_version:0};
  assert.equal(await call(w.account,{id:9},{active:false,version:0}),200);
  assert.ok(queries.some(([q])=>q.includes("session_version=session_version+1")));
  assert.ok(queries.some(([q,a])=>q.includes("workspace_events")&&a[1]==="deactivated"));
  assert.equal(queries.at(-1)[0],"COMMIT");
});
test("audit write failure rolls back case removal",async()=>{
  fail=true;
  assert.equal(await call(w.remove,{case_id:8,assignment:4}),500);
  assert.deepEqual(queries[1][1],[8,4]);
  assert.equal(queries.at(-1)[0],"ROLLBACK");
  fail=false;
});
test("disabled accounts cannot be assigned and stale versions are rejected",async()=>{
  user={role:"legal_staff",disabled_at:"today",session_version:1};
  assert.equal(await call(w.assign,{case_id:2},{user_id:9}),409);
  assert.equal(await call(w.account,{id:9},{active:true,version:0}),409);
  assert.equal(await call(w.account,{id:9},{active:true,version:1}),200);
});
test("case status rejects invalid and stale changes",async()=>{
  assert.equal(await call(w.status,{id:2},{status:"deleted",previous:"open"}),400);
  assert.equal(await call(w.status,{id:2},{status:"closed",previous:"open"}),409);
});
test("old JWT remains revoked after restoration",async()=>{
  const verify=require("../backend/src/middleware/authMiddleware").verifyToken;
  const jwt=require("../backend/node_modules/jsonwebtoken");
  process.env.JWT_SECRET="temporary-test-key";
  tokenRows=[{user_id:9,role:"investigator",session_version:2}];
  for(const version of [0,2]){
    const token=jwt.sign({...tokenRows[0],session_version:version},process.env.JWT_SECRET);
    const res={status(n){this.code=n;return this},json(){}};
    await verify({headers:{authorization:"Bearer "+token}},res,()=>res.code=200);
    assert.equal(res.code,version===2?200:403);
  }
});

test("sign-out preserves assignments, protects admins and rolls back on log failure",async()=>{
  user={role:"investigator",session_version:4};fail=false;
  const revoke=(role="admin")=>call(w.signOut,{id:9},{version:4},role);
  assert.equal(await revoke("investigator"),403);
  assert.equal(await revoke(),200);
  assert.ok(queries.some(([sql])=>sql.includes("session_version+1")));
  assert.ok(!queries.some(([sql])=>sql.includes("DELETE")));
  assert.equal(await call(w.signOut,{id:9},{version:2}),409);
  fail=true;assert.equal(await revoke(),500);assert.equal(queries.at(-1)[0],"ROLLBACK");
  fail=false;user.role="admin";assert.equal(await revoke(),403);
});
test("timeline rejects reviewer and returns no events outside case scope",async()=>{
  tokenRows=[];
  const res={set(){},sendStatus:n=>n,json:o=>o};
  const run=role=>w.timeline({user:{role,user_id:7,session_version:2},params:{id:"2"}},res);
  assert.equal(await run("legal_staff"),403);
  assert.equal(await run("investigator"),404);
  assert.match(queries.at(-1)[0],/case_assignments/);
  assert.deepEqual(queries.at(-1)[1],[2,7,2]);
  tokenRows=Array(201).fill({category:"Case"});
  const result=await run("admin");
  assert.equal(result.events.length,200);assert.equal(result.more,true);
});
test("extension filters are exact and pages clamp after refresh",async()=>{
  const {filterRegistry,windowRows}=await import("../frontend/src/components/registry.mjs");
  const rows=["A.JPG","b.jpg.tmp","c.jpg","d"].map(file_name=>({file_name}));
  assert.deepEqual(filterRegistry(rows,[],{ext:"JPG"}),[rows[0],rows[2]]);
  assert.deepEqual(windowRows(rows,7,3),{page:2,pages:2,items:[rows[3]]});
  assert.deepEqual(windowRows([],1,12).items,[]);
});
