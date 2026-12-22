const test = require("node:test");
const assert = require("node:assert/strict");
const db = require.resolve("../backend/src/db");
const queries = [];
require.cache[db] = {loaded:true, exports:{query:async (sql, params) => {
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
test("reviewer creation restricts role and public signup stays investigator", async () => {
  const body = {full_name:"Test", email:"test@example.invalid", password:"synthetic-test-only"};
  for (const role of ["legal_staff","forensic_analyst","admin"]) {
    const res = response();
    await auth.createReviewer({body:{...body,role}},res);
    if (role === "admin") assert.equal(res.code,400);
    else assert.equal(res.data.role,role);
  }
  const res = response();
  await auth.register({body:{...body,role:"legal_staff"}},res);
  assert.equal(res.data.role,"investigator");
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
