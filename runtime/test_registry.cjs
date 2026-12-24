const test = require("node:test");
const assert = require("node:assert/strict");
const queries=[];
let count=1;
require.cache[require.resolve("../backend/src/db")]={loaded:true,exports:{
  async query(sql,args){
    queries.push({sql,args});
    if(count<0)throw Error("private error");
    return {rowCount:count,rows:[]};
  }
}};
const registry=require("../backend/src/services/employeeRegistry");
const auth=require("../backend/src/controllers/authController");
const body={employee_id:" emp-001 ",email:" Staff@Example.org ",full_name:"Example",
  department:"Lab",designation:"Investigator",role:"admin",password:"unused"};
function response(){return {code:200,status(code){this.code=code;return this},json(data){this.data=data}}}
test("public registration never saves credentials or issues a session",async()=>{
  const a=response(),b=response();
  await auth.register({body,ip:"a"},a);
  const {sql,args}=queries.at(-1);
  assert.deepEqual(args.slice(0,2),["EMP-001","staff@example.org"]);
  assert.match(args[2],/^[a-f0-9]{64}$/);
  assert.equal(args[3],false);
  assert.match(sql,/UPDATE investigator_registry/);
  assert.match(sql,/retired_at IS NULL AND enrolled_at IS NULL/);
  assert.match(sql,/NOT EXISTS/);
  assert.doesNotMatch(sql,/INSERT INTO users/i);
  assert.equal(a.code,202);
  assert.deepEqual(Object.keys(a.data),["message"]);
  count=0;
  await auth.register({body,ip:"b"},b);
  assert.deepEqual(b.data,a.data);
  assert.equal(b.code,a.code);
});
test("invalid IDs blocked before database",async()=>{
  const n=queries.length;
  for(const employee_id of [null,{},[], "x@", "a".repeat(41)]){
    const r=response();
    await auth.register({body:{...body,employee_id},ip:"c"},r);
    assert.equal(r.code,400);
  }
  assert.equal(queries.length,n);
});
test("registry routes enforce authentication and admin role",()=>{
  const router=require("../backend/src/routes/authRoutes");
  const routes=router.stack.filter(l=>l.route.path.startsWith("/registry"));
  assert.equal(routes.length,4);
  for(const l of routes){
    const [verify,gate]=l.route.stack;
    assert.equal(verify.handle,require("../backend/src/middleware/authMiddleware").verifyToken);
    for(const role of ["admin","investigator","legal_staff","forensic_analyst"]){
      const r=response();
      gate.handle({user:{role}},r,()=>r.status(200));
      assert.equal(r.code,role==="admin"?200:403);
    }
  }
});
test("duplicate entries rejected and changes attributed to acting admin",async()=>{
  for(const fn of [registry.add,registry.retire]){
    for(count of [0,1]){
      const r=response();
      await fn({body,user:{user_id:7}},r);
      assert.equal(r.code,count?(fn===registry.add?201:200):409);
      assert.equal(queries.at(-1).args.at(-1),7);
    }
  }
});
test("database failures never create a fallback account",async()=>{
  count=-1;
  const r=response();
  await auth.register({body,ip:"d"},r);
  assert.equal(r.code,503);
  assert.doesNotMatch(r.data.error,/private/);
});
test("request throttling",async()=>{
  count=0;
  const r=response();
  for(let i=0;i<11;i++)await auth.register({body,ip:"e"},r);
  assert.equal(r.code,429);
});
