const fs = require("node:fs");
const path = require("node:path");
const {randomBytes} = require("node:crypto");
const dotenv = require("dotenv");

// The demo has one Express process. No await between comparing the old
// digest and replacing the file. Keep the offline setup tool compatible.
module.exports = function persist(id, previous, digest,
  file = path.resolve(__dirname, "../../.env")) {
  const key = "ADMIN_APPROVAL_" + id;
  if (!Number.isSafeInteger(id) || id < 1 || !/^[a-f0-9]{64}$/.test(digest) ||
      !fs.lstatSync(file).isFile()) throw Error("Invalid approval configuration");
  const raw = fs.readFileSync(file, "utf8");
  const before = dotenv.parse(raw);
  if (before[key] !== previous || process.env[key] !== previous) throw Error("Configuration changed");
  const pattern = new RegExp("^" + key + "=[a-f0-9]{64}(?=\\r?$)", "gm");
  const line = key + "=" + digest;
  if (previous && raw.match(pattern)?.length !== 1) throw Error("Unexpected configuration");
  const next = previous ? raw.replace(pattern, line) : raw + "\n" + line + "\n";
  const parsed = dotenv.parse(next);
  if (parsed[key] !== digest || Object.keys(before).some(k => k !== key && before[k] !== parsed[k]))
    throw Error("Configuration validation failed");
  const tmp = file + "." + randomBytes(12).toString("hex");
  try {
    fs.writeFileSync(tmp,next,{flag:"wx",mode:0o600});
    fs.renameSync(tmp,file);
  } finally {
    fs.rmSync(tmp,{force:true});
  }
  process.env[key] = digest;
};
