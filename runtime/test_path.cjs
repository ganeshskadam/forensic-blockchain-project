const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
test("reject traversal and symlinks",()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"forensic-path-test-"));
 try {
   fs.mkdirSync(path.join(tmp,"src/utils"),{recursive:true});
   fs.mkdirSync(path.join(tmp,"uploads/evidence"),{recursive:true});
   fs.copyFileSync("backend/src/utils/evidencePath.js",path.join(tmp,"src/utils/evidencePath.js"));
   fs.writeFileSync(path.join(tmp,"uploads/evidence/sample.txt"),"synthetic");
   fs.writeFileSync(path.join(tmp,"private.txt"),"synthetic outside");
   fs.symlinkSync(path.join(tmp,"private.txt"),path.join(tmp,"uploads/evidence/link.txt"));
   const {safeEvidencePath}=require(path.join(tmp,"src/utils/evidencePath.js"));
   assert.equal(safeEvidencePath("uploads/evidence/sample.txt"),path.join(tmp,"uploads/evidence/sample.txt"));
   assert.throws(()=>safeEvidencePath("private.txt"));
   assert.throws(()=>safeEvidencePath("uploads/evidence/link.txt"));
   assert.throws(()=>safeEvidencePath("uploads/evidence"));
 } finally {fs.rmSync(tmp,{force:true,recursive:true})}
});
