const test=require("node:test"),assert=require("node:assert/strict");
const bcrypt=require("../backend/node_modules/bcrypt");
const actor={user_id:1,role:"admin",session_version:0,email:"owner@example.invalid"};
const user={user_id:2,role:"investigator",session_version:0,email:"member@example.invalid"};
const other={...actor,user_id:3};
const password="synthetic test fixture";
const hash=bcrypt.hashSync(password,4);
let sent,queries=[],fail=false;
const client={release(){},async query(q,args){
  queries.push(q);
  if(fail&&q.includes("'changed email'"))throw Error("fake failure");
  if(q.includes("FOR UPDATE"))return {rows:[actor,user,other].filter(u=>args.includes(u.user_id)).map(u=>({...u,password_hash:hash,mfa_secret:u.role==="admin"?"mock":null}))};
  return {rowCount:0};
}};
for(const [name,exports] of Object.entries({"db":{connect:async()=>client},"services/authenticator":{open:()=>1,match:(_,v)=>v==="123456"?1:null},"services/enrollment":{deliver:async m=>{sent=m}}})){
  const id=require.resolve("../backend/src/"+name);
  require.cache[id]={loaded:true,exports};
}
const change=require("../backend/src/services/emailChange");
async function run(u,body){
  const res={code:200,set(){},status(n){this.code=n;return this},json(data){this.data=data}};
  await change({user:u,body},res);return res;
}
const email="new@example.invalid",request={op:"request",email,password,checked:true,reason:"confirmed in person",version:0,factor:"123456"};
test("admins cannot change their own or another administrator address",async()=>{
  assert.equal((await run(actor,request)).code,403);
  assert.equal((await run(actor,{...request,target:3})).code,409);
  assert.equal((await run(user,{...request,target:1})).code,403);
  assert.equal(sent,undefined);
});
test("assistance requires fresh factor and employee confirmation, rollback and single use",async()=>{
  assert.equal((await run(actor,{...request,target:2,factor:""})).code,403);
  assert.equal((await run(actor,{...request,target:2})).code,200);
  const body={op:"confirm",email,code:sent.code};
  assert.equal((await run(actor,{...body,target:2})).code,403);
  assert.equal((await run(user,{...body,email:"else@example.invalid"})).code,400);
  fail=true;
  assert.equal((await run(user,body)).code,503);
  assert.equal(queries.at(-1),"ROLLBACK");
  fail=false;
  assert.equal((await run(user,body)).data.changed,true);
  assert.ok(queries.some(q=>q.includes("session_version=session_version+1")));
  assert.equal((await run(user,body)).code,409);
});
test("self-service rejects wrong password and expires after five mismatches",async()=>{
  assert.equal((await run(user,{...request,password:"wrong"})).code,403);
  assert.equal((await run(user,request)).code,200);
  for(let i=0;i<5;i++)assert.equal((await run(user,{op:"confirm",email,code:"bad"})).code,400);
  assert.equal((await run(user,{op:"confirm",email,code:sent.code})).code,409);
});
test("waveform measures stereo peak and silence",async()=>{
  const {envelope,level}=await import("../frontend/src/components/wave.mjs");
  const w=envelope([[0,.25,0,0],[0,0,-.5,0]],4);
  assert.equal(w.at,.5);assert.equal(w.duration,1);assert.equal(level(w.peak),"-6.0 dBFS");
  assert.equal(envelope([[0,0]],2).peak,0);
});
