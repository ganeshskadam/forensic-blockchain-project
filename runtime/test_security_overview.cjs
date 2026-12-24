const test=require("node:test"),assert=require("node:assert/strict");
let called=0,fail=false;
const db=require.resolve("../backend/src/db");
require.cache[db]={loaded:true,exports:{async query(sql){
  called++;
  if(fail)throw Error("private diagnostic");
  assert.match(sql,/mfa_until>now/);
  assert.match(sql,/role<>'admin'/);
  assert.match(sql,/LIMIT 100/);
  return {rows:[{checked:"now",passwords:4,failed_factors:1,
    accounts:[{user_id:1,active:true,enabled:false,role:"admin",mfa_codes:["private"],password_hash:"private"}],
    events:[{action:"authenticator temporarily locked",details:"private"},{action:"issued authenticator recovery code"},{action:"private"}]}]};
}}};
const overview=require("../backend/src/services/securityOverview");
const response=()=>({code:200,status(n){this.code=n;return this},set(k,v){this[k]=v;return this},json(data){this.data=data}});
test("security overview admin gate precedes all database reads",async()=>{
  const route=require("../backend/src/routes/authRoutes").stack.find(l=>l.route.path==="/security-overview").route;
  assert.equal(route.stack[0].handle,require("../backend/src/middleware/authMiddleware").verifyToken);
  for(const role of ["investigator","legal_staff","forensic_analyst"]){
    const r=response();
    route.stack[1].handle({user:{role}},r,()=>assert.fail("role allowed"));
    assert.equal(r.code,403);
    await overview({user:{role}},r);
    assert.equal(r.code,403);
  }
  assert.equal(called,0);
});
test("overview exposes safe fields and known event types only",async()=>{
  const r=response();
  await overview({user:{role:"admin"}},r);
  assert.equal(r.code,200);
  assert.match(r["Cache-Control"],/no-store/);
  assert.equal(r.data.failed_factors,1);
  assert.deepEqual(r.data.events.map(e=>e.category),["alert","recovery"]);
  assert.doesNotMatch(JSON.stringify(r.data),/private|password_hash|mfa_codes/);
});
test("database failure reports unavailable instead of false zero counts",async()=>{
  fail=true;
  const r=response();
  await overview({user:{role:"admin"}},r);
  assert.equal(r.code,503);
  assert.doesNotMatch(JSON.stringify(r.data),/private/);
});
