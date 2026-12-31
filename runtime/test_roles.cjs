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

test("case, evidence and custody routes enforce the configured roles", () => {
  // Exercise actual route declarations without invoking a controller or database.
  const stub = new Proxy({}, {get: () => () => {}});
  for (const name of ["controllers/casesController","controllers/custodyController",
    "controllers/evidenceController","services/analysisHistory","db"]) {
    const id = require.resolve("../backend/src/" + name);
    require.cache[id] = {loaded:true, exports:stub};
  }
  const upload = require.resolve("../backend/src/middleware/uploadMiddleware");
  require.cache[upload] = {loaded:true, exports:{single:()=>()=>{}}};
  const {verifyToken} = require("../backend/src/middleware/authMiddleware");
  const {requireCaseAccess} = require("../backend/src/middleware/caseAccessMiddleware");
  for (const name of ["cases", "custody", "evidence"]) {
    const router = require("../backend/src/routes/" + name + "Routes");
    assert.ok(router.stack.length);
    for (const {route} of router.stack) {
      const handlers = route.stack.map(layer => layer.handle);
      const label = name + " " + Object.keys(route.methods) + " " + route.path;
      assert.equal(handlers[0], verifyToken, label);
      const adminOnly = (name === "cases" && (route.methods.post || route.methods.patch)) ||
        ["/batch/plan", "/batch/run", "/audit/all", "/:id/audit-report", "/:id/preview-history"].includes(route.path);
      const reviewList = route.path === "/review/assigned";
      const history = route.path === "/:id/review-history";
      if (name === "custody" || (name === "evidence" && !adminOnly && !reviewList &&
          !(route.path === "/" && route.methods.get))) {
        assert.ok(handlers.slice(2,-1).includes(requireCaseAccess), label);
      }
      for (const role of ["admin","investigator","legal_staff","forensic_analyst"]) {
        let status;
        const res = {status(n){status=n; return this},json(){}};
        handlers[1]({user:{role}},res,()=>{status=200});
        const allow = reviewList || history
          ? role === "forensic_analyst" || (role === "legal_staff" && route.methods.get)
          : role === "admin" || (role === "investigator" && !adminOnly);
        assert.equal(status, allow ? 200 : 403, label + " " + role);
      }
    }
  }
});
