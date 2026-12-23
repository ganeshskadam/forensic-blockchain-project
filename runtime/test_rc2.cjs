const test=require("node:test"),assert=require("node:assert/strict");
const crypto=require("node:crypto"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const bcrypt=require("../backend/node_modules/bcrypt");
const password=bcrypt.hashSync("initial password",4);
let item,logOK=true;
const calls=[];
const cache=(name,exports)=>require.cache[require.resolve("../backend/src/"+name)]={loaded:true,exports};
cache("db",{query:async(sql,args)=>{
  calls.push({sql,args});
  if(sql.includes("password_hash FROM"))return {rows:[{password_hash:password}]};
  if(sql.startsWith("SELECT e."))return {rows:item?[item]:[]};
  return {rowCount:logOK?1:0};
}});
cache("utils/evidencePath",{safeEvidencePath:s=>s});
const change=require("../backend/src/services/changePassword");
const {preview,render}=require("../backend/src/services/preview");
async function invoke(handler,body){
  calls.length=0;
  const res={code:200,set(){return this},sendStatus(n){this.code=n},status(n){this.code=n;return this},json(value){this.data=value}};
  await handler({ip:"127.0.0.1",params:{id:"sample"},user:{user_id:7,session_version:2},body},res);
  return res;
}
test("queue counts overlapping groups once and uses same registry filter",async()=>{
 const {overview,filterRegistry}=await import("../frontend/src/components/registry.mjs");
 const rows=[{file_name:"a.TXT"},{file_name:"b.txt",ai_result:"OK"},{sha256_hash:"a".repeat(64)},{sha256_hash:"b".repeat(64),ai_result:"OK"}];
 const o=overview(rows);
 assert.equal(o.alerts,3);assert.equal(o.both,1);
 assert.equal(filterRegistry(rows,[],{mode:"attention"}).length,3);
 assert.equal(o.groups[0][1],2);
});
test("preview blocks unsupported media and text remains literal",()=>{
 assert.equal(render(Buffer.from("x"),"x.jpg"),null);
 assert.equal(render(Buffer.from("<svg/>"),"x.svg"),null);
 assert.equal(render(Buffer.from("<b>"),"x.txt").content,"<b>");
 assert.equal(render(Buffer.from("x".repeat(8200)),"x.csv").truncated,true);
});
test("preview only returns matched bytes after scoped access logging",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"rc2-"));
 try{
  const file=path.join(dir,"f");fs.writeFileSync(file,"demo");
  item={storage_path:file,file_name:"f.txt",case_id:3,file_size_bytes:4,sha256_hash:crypto.createHash("sha256").update("demo").digest("hex")};
  assert.equal((await invoke(preview)).data.content,"demo");
  assert.match(calls[1].sql,/case_assignments/);
  assert.deepEqual(calls[1].args.slice(-3),[2,3,"127.0.0.1"]);
  logOK=false;
  assert.equal((await invoke(preview)).code,403);
  fs.writeFileSync(file,"edit");
  assert.equal((await invoke(preview)).code,409);
  assert.equal(calls.length,1);
  item=null;assert.equal((await invoke(preview)).code,404);
 }finally{logOK=true;fs.rmSync(dir,{force:true,recursive:true})}
});
test("password change requires current password, checks size and invalidates sessions",async()=>{
 const next="replacement password";
 assert.equal((await invoke(change,{current:"wrong",next})).code,403);
 assert.equal((await invoke(change,{current:"initial password",next:"x".repeat(73)})).code,400);
 assert.equal((await invoke(change,{current:"initial password",next})).code,200);
 assert.match(calls[1].sql,/session_version=session_version\+1/);
 assert.deepEqual(calls[1].args.slice(1),[7,2]);
 assert.ok(await bcrypt.compare(next,calls[1].args[0]));
});
