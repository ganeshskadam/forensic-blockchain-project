const { execFile } = require("node:child_process");
const run = require("node:util").promisify(execFile);
const path = require("node:path");
const root = path.resolve(__dirname, "../../..");
const { contract } = require("../blockchain");
const active = new Set();
async function analyzeEvidence(id, file, trigger, user) {
  if (!["upload", "manual_reanalysis"].includes(trigger) ||
      !Number.isSafeInteger(Number(user)) || Number(user) < 1) throw Error("Invalid request");
  if (active.has(id) || active.size >= 2) throw Error("Busy");
  active.add(id);
  try {
    const [hash] = await contract.getEvidence(id);
    if (!/^[a-f0-9]{64}$/.test(hash)) throw Error("Invalid blockchain digest");
    const { stdout } = await run(path.join(root,"forensic-ai/bin/python3"),
      [path.join(root,"ai-engine/run_verified.py"), id, path.resolve(root,"backend",file),
       trigger, String(user), hash], { cwd: root, timeout: 300000, maxBuffer: 1048576 });
    return { success: true, output: stdout, saved: JSON.parse(stdout) };
  } catch (error) {
    console.error("Analysis failed", error.code || "verification or processing error");
    throw Error("Analysis unavailable. Check the evidence and chain.");
  } finally { active.delete(id); }
}
module.exports = { analyzeEvidence };
