const test=require("node:test");
const assert=require("node:assert/strict");
const {requireRole}=require("../backend/src/middleware/roleMiddleware");
test("evidence role policy",()=>{
  for(const [role,expected] of [["admin",200],["investigator",200],["legal_staff",403],["forensic_analyst",403],[null,401]]){
    let status;
    const res={status(n){status=n;return this},json(){}};
    requireRole("admin","investigator")({user:role?{role}:null},res,()=>status=200);
    assert.equal(status,expected);
  }
});
