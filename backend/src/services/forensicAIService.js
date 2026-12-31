const { execFile } = require("node:child_process");
const run = require("node:util").promisify(execFile);
const path = require("node:path");
const root = path.resolve(__dirname, "../../..");
const { contract } = require("../blockchain");
const active = new Set();
const failures = new Map([
  [21, [403, "Screening permission denied. Check your role and case assignment."]],
  [22, [409, "Evidence verification failed or screening is already in progress. Check integrity and history."]],
  [23, [422, "A required file is missing. Ask an administrator to check storage and screening tools."]],
  [24, [422, "The engine could not validate the screening report. Check file support and analysis data."]]
]);
class ScreeningError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
async function analyzeEvidence(id, file, trigger, user, batch = false) {
  if (!["upload", "manual_reanalysis"].includes(trigger) ||
      !Number.isSafeInteger(Number(user)) || Number(user) < 1) throw Error("Invalid request");
  if (active.has(id) || active.size >= 2) throw new ScreeningError(409, "Screening is busy. Check history before retrying.");
  active.add(id);
  try {
    const [hash] = await contract.getEvidence(id);
    if (!/^[a-f0-9]{64}$/.test(hash)) throw Error("Invalid blockchain digest");
    const { stdout } = await run(path.join(root,"forensic-ai/bin/python3"),
      [path.join(root,"ai-engine/run_verified.py"), id, path.resolve(root,"backend",file),
       trigger, String(user), hash, ...(batch ? ["--batch121"] : [])], { cwd: root, timeout: 300000, maxBuffer: 1048576 });
    return { success: true, output: stdout, saved: JSON.parse(stdout) };
  } catch (error) {
    console.error("Analysis failed", error.code || "verification or processing error");
    if (failures.has(error.code)) throw new ScreeningError(...failures.get(error.code));
    throw Error("Analysis unavailable. Check the evidence and chain.");
  } finally { active.delete(id); }
}
module.exports = { analyzeEvidence, ScreeningError };
