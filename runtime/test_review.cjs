const test = require("node:test");
const assert = require("node:assert/strict");
const db = require.resolve("../backend/src/db");
const queries = [];
let mockHash;
require.cache[db] = {loaded:true, exports:{query:async (sql, params) => {
  if (sql.startsWith("SELECT password_hash")) return {rows:[{password_hash:mockHash}]};
  queries.push({sql,params});
  return {rows: sql.includes("INSERT INTO users") ? [{role:params[3]}] : []};
}}};
const auth = require("../backend/src/controllers/authController");
const list = require("../backend/src/services/reviewList");
function response() {
  return {
    status(n){this.code=n;return this},
    json(data){this.data=data},
    set(){return this}
  };
}
test("reviewer creation route only admits admins", () => {
  const router = require("../backend/src/routes/authRoutes");
  const route = router.stack.find(layer => layer.route.path === "/reviewers").route;
  assert.equal(route.stack[0].handle, require("../backend/src/middleware/authMiddleware").verifyToken);
  for (const role of ["admin","investigator","legal_staff","forensic_analyst"]) {
    const res = response();
    route.stack[1].handle({user:{role}},res,()=>res.status(200));
    assert.equal(res.code,role === "admin" ? 200 : 403);
  }
});
test("reviewer creation restricts role and public signup cannot set a role", async () => {
  const body = {full_name:"Test", email:"test@example.invalid", password:"synthetic-test-only"};
  for (const role of ["legal_staff","forensic_analyst","admin"]) {
    const res = response();
    await auth.createReviewer({body:{...body,role}},res);
    if (role === "admin") assert.equal(res.code,400);
    else assert.equal(res.data.role,role);
  }
  const res = response();
  await auth.register({body:{...body,role:"legal_staff"}},res);
  assert.equal(res.code,400);assert.equal(res.data.role,undefined);
});
test("review list uses authenticated assignment and excludes private fields",async () => {
  const res = response();
  await list({user:{user_id:8},query:{user_id:2}},res);
  const {sql,params} = queries.at(-1);
  assert.deepEqual(params,[8]);
  assert.match(sql,/a.case_id=e.case_id AND a.user_id=\$1/);
  assert.doesNotMatch(sql,/storage_path|notes|email/);
  assert.deepEqual(res.data,[]);
});
test("POST users is admin-only and permits exactly the four supported roles", async () => {
  const router = require("../backend/src/routes/authRoutes");
  const route = router.stack.find(({route}) => route.path === "/users" && route.methods.post).route;
  const [verify, gate, create] = route.stack.map(layer => layer.handle);
  assert.equal(verify,require("../backend/src/middleware/authMiddleware").verifyToken);
  const body = {full_name:"Demo",email:"demo@example.invalid",password:"synthetic-test-only"};
  for (const role of ["investigator","legal_staff","forensic_analyst","admin"]) {
    const result = response();
    gate({user:{role}},result,()=>result.status(200));
    assert.equal(result.code,role === "admin" ? 200 : 403);
    if (role === "admin") continue;
    const created = response();
    await create({body:{...body,role}},created);
    assert.equal(created.code,201);
    assert.equal(created.data.role,role);
  }
  for (const role of [undefined, "superuser", ["admin"]]) {
    const res = response();
    await create({body:{...body,role}},res);
    assert.equal(res.code,400);
  }
  const signup = response();
  await auth.register({body:{...body,role:"admin"}},signup);
  assert.equal(signup.code,400);assert.equal(signup.data.role,undefined);
});

test("admin creation needs the acting admin password and private answer", async () => {
  const {createHash,randomBytes} = require("node:crypto");
  const currentPassword = randomBytes(16).toString("hex");
  const approvalAnswer = randomBytes(16).toString("hex");
  mockHash = await require("../backend/node_modules/bcrypt").hash(currentPassword,4);
  const body = {role:"admin",email:"new@example.invalid",full_name:"Demo",password:"new-account-only"};
  const attempt = async (extra,id=901) => {
    const res=response();
    await auth.createManagedUser({user:{user_id:id,role:"admin"},body:{...body,...extra}},res);
    return res.code;
  };
  const initial = queries.length;
  delete process.env.ADMIN_APPROVAL_901;
  assert.equal(await attempt({currentPassword,approvalAnswer}),503);
  process.env.ADMIN_APPROVAL_901 = createHash("sha256").update(approvalAnswer).digest("hex");
  assert.equal(await attempt({currentPassword,approvalAnswer},902),503);
  assert.equal(await attempt({}),403);
  assert.equal(await attempt({currentPassword,approvalAnswer:"wrong"}),403);
  assert.equal(await attempt({currentPassword:"wrong",approvalAnswer}),403);
  assert.equal(queries.length,initial);
  assert.equal(await attempt({currentPassword,approvalAnswer}),201);
  assert.equal(queries.at(-1).params[3],"admin");
  for(let i=0;i<5;i++) assert.equal(await attempt({}),403);
  assert.equal(await attempt({currentPassword,approvalAnswer}),429);
  delete process.env.ADMIN_APPROVAL_901;
});
