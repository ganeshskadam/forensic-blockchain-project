const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const bcrypt = require("../backend/node_modules/bcrypt");
const modulePath = require.resolve("../backend/src/services/adminCode");
const persist = require(modulePath);
const db = require.resolve("../backend/src/db");
const password = crypto.randomBytes(24).toString("hex");
const password_hash = bcrypt.hashSync(password,4);
require.cache[db] = {loaded:true,exports:{query: async () => ({rows:[{password_hash}]})}};
const dir = fs.mkdtempSync(path.join(os.tmpdir(),"approval-"));
const file = path.join(dir,".env");
require.cache[modulePath].exports = (id,old,digest) => persist(id,old,digest,file);
const auth = require("../backend/src/controllers/authController");
const router = require("../backend/src/routes/authRoutes");
const digest = v => crypto.createHash("sha256").update(v).digest("hex");
const key = "ADMIN_APPROVAL_997";
delete process.env[key];
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
async function call(fn,body={},session="test") {
  const res={code:200,set(){return this},status(n){this.code=n;return this},json(data){this.data=data}};
  await fn({user:{user_id:997,role:"admin"},headers:{authorization:session},body},res);
  return res;
}
test("approval routes require authenticated admin",()=>{
  const routes=router.stack.filter(x=>x.route.path.startsWith("/approval"));
  assert.equal(routes.length,3);
  for(const {route} of routes){
    assert.equal(route.stack[0].handle,require("../backend/src/middleware/authMiddleware").verifyToken);
    for(const role of ["legal_staff","investigator","forensic_analyst"]){
      let status;
      route.stack[1].handle({user:{role}},{status(n){status=n;return this},json(){}},()=>assert.fail());
      assert.equal(status,403);
    }
  }
});
test("browser enrollment, session binding, activation, reuse and rotation",async()=>{
  fs.writeFileSync(file,"KEEP=unchanged\n");
  assert.equal((await call(auth.prepareCode,{})).code,403);
  const first=await call(auth.prepareCode,{currentPassword:password});
  const code=first.data.code;
  assert.match(code,/^[0-9a-f]{32}$/);
  assert.equal(process.env[key],undefined);
  assert.equal((await call(auth.activateCode,{code},"different")).code,409);
  assert.equal((await call(auth.activateCode,{code})).code,200);
  assert.equal((await call(auth.activateCode,{code})).code,409);
  assert.deepEqual((await call(auth.codeStatus)).data,{configured:true});
  assert.equal((await call(auth.prepareCode,{currentPassword:password})).code,403);
  const replacement=await call(auth.prepareCode,{currentPassword:password,approvalAnswer:code});
  assert.equal(process.env[key],digest(code));
  const next=replacement.data.code;
  assert.equal((await call(auth.activateCode,{code:next})).code,200);
  assert.equal(fs.readFileSync(file,"utf8").trim().split(/\n+/).join("\n"),"KEEP=unchanged\n"+key+"="+digest(next));
  assert.throws(()=>persist(997,digest(code),digest(code),file));
  assert.equal(process.env[key],digest(next));
});
