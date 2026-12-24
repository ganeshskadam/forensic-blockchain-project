const test=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const a=require("../backend/src/services/authenticator");
const db=require.resolve("../backend/src/db");
let account,locks=0;
const client={release(){},async query(sql,args){
  if(sql.includes("FROM users WHERE user_id=$1"))return {rows:[account]};
  if(sql.includes("mfa_attempts=$2")){account.mfa_attempts=args[1];account.blocked=args[2];locks++}
  return {rows:[]};
}};
require.cache[db]={loaded:true,exports:{connect:async()=>client}};
const flow=require("../backend/src/services/secondFactor");
const key=crypto.randomBytes(32);
const secret=Buffer.from("12345678901234567890");
test("RFC 6238 SHA1 six-digit suffix and replay prevention",()=>{
  assert.equal(a.token(secret,1),"287082");
  assert.equal(a.match(secret,"287082",-1,59000),1);
  assert.equal(a.match(secret,"287082",1,59000),null);
  assert.equal(a.match(secret,"287082",-1,150000),null);
  assert.equal(a.base32(secret),"GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
});
test("encrypted authenticator data is bound to the account",()=>{
  const box=a.seal(1,secret,key);
  assert.deepEqual(a.open(1,box,key),secret);
  assert.throws(()=>a.open(2,box,key));
  assert.throws(()=>a.open(1,box,crypto.randomBytes(32)));
});
test("recovery codes are independent and normalized",()=>{
  const c=a.recovery();
  assert.equal(a.digest(c),a.digest(c.replaceAll("-","").toLowerCase()));
  assert.notEqual(a.digest(c),a.digest(a.recovery()));
});
test("required accounts must enroll before receiving a JWT",()=>{
  const account={user_id:7,session_version:1,role:"investigator",mfa_required:true};
  const result=flow.begin(account,false);
  assert.equal(result.token,undefined);
  assert.equal(result.stage,"enroll");
  assert.match(result.qr,/^data:image\/svg\+xml/);
  assert.match(result.manual,/^[A-Z2-7]{32}$/);
});
async function verify(challenge,code){
  const res={set(){return this},status(n){this.code=n;return this},json(data){this.data=data}};
  await flow.verify({body:{challenge,code}},res);
  return res;
}
test("stale challenge denied and repeated failures across challenges lock the account",async()=>{
  const u={user_id:1,session_version:1,role:"admin",mfa_secret:a.seal(1,secret),mfa_codes:[],mfa_step:-1,mfa_attempts:0};
  account={...u,session_version:2};
  const result=flow.begin(u,false);
  assert.equal(result.token,undefined);
  assert.equal(result.stage,"verify");
  assert.equal((await verify(result.challenge,"wrong")).code,409);
  account={...u};
  for(let i=0;i<6;i++){
    const r=await verify(flow.begin(u,true).challenge,"wrong");
    assert.equal(r.code,i<4?400:429);
    assert.equal(r.data.token,undefined);
  }
  assert.equal(locks,5);
});
test("recovery proof only creates a replacement challenge",async()=>{
  const code=a.recovery();
  account={user_id:3,role:"admin",session_version:2,mfa_codes:[a.digest(code)],mfa_secret:a.seal(3,secret)};
  const c=flow.begin(account,false);
  const r=await verify(c.challenge,code);
  assert.equal(r.data.stage,"enroll");
  assert.equal(r.data.token,undefined);
  assert.equal((await verify(c.challenge,code)).code,409);
});
