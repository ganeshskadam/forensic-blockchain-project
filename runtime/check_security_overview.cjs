// Read-only smoke test on the configured local demo. No names or credentials printed.
const pool=require("../backend/src/db");
const overview=require("../backend/src/services/securityOverview");
const assert=require("node:assert/strict");
(async()=>{
  const db=await pool.connect();
  try{
    await db.query("BEGIN READ ONLY");
    pool.query=db.query.bind(db);
    const r={code:200,set(){return this},status(n){this.code=n;return this},json(data){this.data=data}};
    await overview({user:{role:"admin"}},r);
    assert.equal(r.code,200,"Overview query unavailable. Check migrations and database access.");
    const {accounts,events}=r.data;
    assert.ok(events.length<=100);
    assert.ok(accounts.every(a=>typeof a.enabled==="boolean"&&typeof a.active==="boolean"));
    const {rows:[counts]}=await db.query("SELECT count(*)::int AS total FROM users");
    assert.equal(accounts.length,counts.total);
    console.log("Read-only overview check passed.",accounts.length,"accounts,",events.length,"recent events.");
  }finally{await db.query("ROLLBACK");db.release(true)}
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>pool.end());
