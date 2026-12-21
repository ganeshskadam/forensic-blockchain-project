const path=require("node:path");
const fs=require("node:fs");
const backend=path.resolve(__dirname,"../..");
const root=path.join(backend,"uploads/evidence");
function safeEvidencePath(value){
  if(typeof value!=="string" || !value) throw Error("Missing evidence path");
  const candidate=path.resolve(backend,value);
  if(!candidate.startsWith(root+path.sep)) throw Error("Unsafe evidence path");
  if(fs.realpathSync(root)!==root || fs.realpathSync(candidate)!==candidate ||
      !fs.lstatSync(candidate).isFile()) throw Error("Unsafe evidence path");
  return candidate;
}
module.exports={safeEvidencePath};
