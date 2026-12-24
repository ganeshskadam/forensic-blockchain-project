const pool = require("../src/db");
const fs = require("node:fs");
const path = require("node:path");
(async () => {
  const expected = fs.readFileSync(path.join(__dirname,"../../runtime/state/database"),"utf8").trim();
  const {rows} = await pool.query("SELECT current_database() AS db");
  if (!/^forensic_demo_/.test(expected) || rows[0].db !== expected) throw Error("Wrong demo database");
  await pool.query(fs.readFileSync(path.join(__dirname,"../../database/migrations/023_workspace.sql"),"utf8"));
  await pool.query(fs.readFileSync(path.join(__dirname,"../../database/migrations/024_review.sql"),"utf8"));
  await pool.query(fs.readFileSync(path.join(__dirname,"../../database/migrations/025_legacy_reviews.sql"),"utf8"));
  await pool.query(fs.readFileSync(path.join(__dirname,"../../database/migrations/026_employee_registry.sql"),"utf8"));
  await pool.query(fs.readFileSync(path.join(__dirname,"../../database/migrations/027_enrollment.sql"),"utf8"));
  await pool.query(fs.readFileSync(path.join(__dirname,"../../database/migrations/028_authenticator.sql"),"utf8"));
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>pool.end());
