const test=require("node:test");
const assert=require("node:assert/strict");
let row,sqls=[],eligible=true;
const db={async query(sql,args){
  sqls.push([sql,args]);
  if(sql.startsWith("UPDATE investigator_registry SET\n    requested_at")){
    row={code_mac:args[2],official_email:"office@example.invalid",full_name:"Demo"};
    return {rows:eligible?[row]:[]};
  }
  if(sql.startsWith("SELECT full_name")) return {rows:row?[row]:[]};
  if(sql.includes("SET code_mac=NULL"))row=null;
  return {rows:[],rowCount:1};
},release(){}};
require.cache[require.resolve("../backend/src/db")]={loaded:true,exports:{query:db.query,connect:async()=>db}};
const flow=require("../backend/src/services/enrollment");
const registry=require("../backend/src/services/employeeRegistry");
const pair=["EX-1","office@example.invalid"];
test("mail delivery restricted to database result and code bound to purpose",async()=>{
  let sent;
  eligible=false;
  await flow.issue(pair,false,()=>assert.fail("ineligible"));
  eligible=true;
  await flow.issue(pair,false,m=>{sent=m});
  assert.match(sent.code,/^\d{8}$/);
  assert.equal(sent.email,row.official_email);
  assert.equal(await flow.confirm(pair,true,sent.code),false);
  assert.equal(await flow.confirm(pair,false,sent.code),true);
  assert.equal(await flow.confirm(pair,false,sent.code),false);
  assert.ok(!sqls.some(([sql])=>sql.includes("INSERT INTO users")));
});
test("approved setup stores a password hash for investigator only",async()=>{
  let code;
  await flow.issue(pair,true,m=>{code=m.code});
  const pwd=require("node:crypto").randomBytes(18).toString("hex");
  await flow.confirm(pair,true,code,pwd);
  const [sql,args]=sqls.find(([q])=>q.includes("INSERT INTO users"));
  assert.match(sql,/'investigator'/);
  assert.ok(await require("../backend/node_modules/bcrypt").compare(pwd,args[2]));
  assert.equal(sqls.at(-1)[0],"COMMIT");
});
test("short setup passwords and empty rejection reasons blocked",async()=>{
  const res={status(n){this.code=n;return this},json(){}};
  await registry.confirm({body:{employee_id:pair[0],email:pair[1],code:"12345678",setup:true,password:"short"}},res);
  assert.equal(res.code,400);
  res.code=null;
  await flow.decide({body:{employee_id:pair[0],decision:"reject",reason:" "}},res);
  assert.equal(res.code,400);
});
test("approval sends a distinct setup message and reports SMTP failures without reversing approval",async()=>{
  const original=db.query;
  const pool=require("../backend/src/db");
  pool.query=async(sql,args)=>sql.startsWith("SELECT official_email")?{rows:[{official_email:pair[1]}]}:original(sql,args);
  try{
    for(const fail of [false,true]){
      const handler=flow.decisionHandler(async m=>{
        assert.equal(m.setup,true);
        assert.equal(m.email,pair[1]);
        assert.match(m.code,/^[0-9]{8}$/);
        if(fail)throw Error("mock SMTP failure");
      });
      let message;
      await handler({body:{employee_id:pair[0],decision:"approve"},user:{user_id:1}},
        {json(data){message=data.message}});
      assert.match(message,fail?/unconfirmed/:/Gmail accepted/);
    }
  }finally{pool.query=original}
});
