const test=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const a=require("../backend/src/services/authenticator");
process.env.JWT_SECRET=crypto.randomBytes(32).toString("hex");
process.env.JWT_EXPIRES_IN="5m";
const seed=crypto.randomBytes(20);
let row;
const events=[];
const client={release(){},async query(sql,params){
  if(sql.includes("SELECT user_id,full_name"))return {rows:[{...row}]};
  if(sql.includes("mfa_codes=$3")){
    row.mfa_codes=params[2];
    row.session_version++;
  }
  if(sql.includes("INSERT INTO workspace_events"))events.push(params);
  return {rows:[],rowCount:1};
}};
require.cache[require.resolve("../backend/src/db")]={loaded:true,exports:{connect:async()=>client}};
const flow=require("../backend/src/services/secondFactor");
function admin(id){
  return {user_id:id,role:"admin",email:"test@example.invalid",session_version:1,mfa_codes:[a.digest(a.recovery())],
          mfa_secret:a.seal(id,seed),mfa_step:-1,mfa_attempts:0};
}
async function verify(start,code,rotate=false){
  const res={set(){return this},status(n){this.statusCode=n;return this},json(data){this.data=data}};
  await flow.verify({body:{challenge:start.challenge,code,rotate,target:999}},res);
  return res;
}
const current=()=>a.token(seed,Math.floor(Date.now()/30000));
test("admin key issuance, personal scope, rotation and self recovery",async()=>{
  row=admin(1);
  const old=row.mfa_codes[0];
  const first=await verify(flow.begin(row,false),current());
  const key=first.data.emergency;
  assert.match(key,/^FC-([0-9A-F]{5}-){7}[0-9A-F]{5}$/);
  assert.ok(!JSON.stringify(row).includes(key));
  assert.equal(row.mfa_codes[0],old);
  const alice=row;
  row=admin(2);
  row.mfa_codes=[...alice.mfa_codes];
  row.mfa_reset=a.digest(key);row.reset_live=true;
  assert.equal((await verify(flow.begin(row,false),key)).statusCode,400);
  const helper=a.recovery();
  row.mfa_reset=a.digest(helper);
  assert.equal((await verify(flow.begin(row,false),helper)).statusCode,400);
  row=alice;
  assert.equal((await verify(flow.begin(row,false),current())).data.emergency,undefined);
  const stale=flow.begin(row,false);
  const replacement=(await verify(flow.begin(row,false),current(),true)).data.emergency;
  assert.ok(replacement && replacement!==key);
  assert.equal((await verify(stale,key)).statusCode,409);
  assert.equal((await verify(flow.begin(row,false),key)).statusCode,400);
  const step=(await verify(flow.begin(row,false),replacement)).data;
  assert.equal(step.stage,"enroll");
  assert.equal(step.token,undefined);
  assert.ok(events.every(([actor,target])=>actor===target));
  assert.ok(!JSON.stringify(events).includes(replacement));
});
test("non-admin rotation flag cannot create an admin key",async()=>{
  row={...admin(3),role:"investigator"};
  const r=await verify(flow.begin(row,false),current(),true);
  assert.ok(r.data.token);
  assert.equal(r.data.emergency,undefined);
});
