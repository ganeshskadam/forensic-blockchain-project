const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const mock=(name,exports)=>require.cache[require.resolve(name)]={loaded:true,exports};
mock("../backend/src/db",{query:async sql=>{
 if(sql.includes("FROM evidence"))return {rows:[{evidence_id:"demo-report-test",file_name:"sample.txt",sha256_hash:"a".repeat(64),uploaded_at:new Date()}]};
 if(sql.includes("FROM ai_analysis"))return {rows:[{analysis_id:1,ai_result:"REVIEW_REQUIRED",engine_version:"2.0.0",analysis_details:{risk_score:42}}]};
 return {rows:[]};
}});
mock("../backend/src/blockchain",{});
mock("../backend/src/services/registrationJournalService",{});
mock("../backend/src/services/blockchainTransactionService",{});
mock("../backend/src/services/forensicAIService",{});
const {downloadEvidenceAuditReport}=require("../backend/src/controllers/evidenceController");
test("encrypted report archive has PDF, text and hash manifest",async()=>{
 let downloaded;
 const res={status(n){throw Error("Report status "+n)},download(p,name,cb){
   downloaded=fs.readFileSync(p);
   cb();
 },json(){}};
 await downloadEvidenceAuditReport({params:{id:"demo-report-test"},body:{password:"synthetic-test-password"},user:{user_id:1}},res);
 assert.ok(downloaded);
 assert.equal(downloaded.readUInt32LE(0),0x04034b50);
 assert.equal(downloaded.readUInt16LE(6)&1,1);
 assert.ok(downloaded.includes(Buffer.from("forensic-audit-demo-report-test.pdf")));
 assert.ok(downloaded.includes(Buffer.from("forensic-audit-demo-report-test.txt")));
 assert.ok(downloaded.includes(Buffer.from("SHA256SUMS")));
});
