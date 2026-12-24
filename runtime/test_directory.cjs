const test=require("node:test"),assert=require("node:assert/strict");
const accounts=Array.from({length:22},(_,i)=>({user_id:i+1,full_name:"Demo User",role:i?"investigator":"admin",disabled_at:i===2?"y":null,mfa_required:i===1,has_authenticator:i===0,last_login_at:i===5?"2026-01-01":null}));
test("directory exact ID, role, state and setup filters",async()=>{
  const {directory,initials}=await import("../frontend/src/components/directory.mjs");
  assert.equal(initials("  Demo User "),"DU");
  assert.equal(directory(accounts,{query:"#1"}).total,1);
  assert.equal(directory(accounts,{factor:"required",state:"active",role:"investigator"}).items[0].user_id,2);
  assert.equal(directory(accounts,{role:"admin",factor:"off"}).total,0);
  assert.equal(directory(accounts,{state:"inactive"}).total,1);
});
test("pagination clamps and missing sign-ins sort last",async()=>{
  const {directory}=await import("../frontend/src/components/directory.mjs");
  assert.equal(directory(accounts,{page:99}).items.length,2);
  assert.equal(directory(accounts,{sort:"login"}).items[0].user_id,6);
  assert.equal(accounts[0].user_id,1);
});
