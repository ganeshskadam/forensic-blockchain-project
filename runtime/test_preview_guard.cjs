const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs");
test("preview route refuses anonymous HTTP requests before database access",async()=>{
 const db=require.resolve("../backend/src/db");
 let calls=0;
 require.cache[db]={loaded:true,exports:{query(){calls++;throw Error()}}};
 for(const name of ["controllers/evidenceController","services/analysisHistory"]){
   const path=require.resolve("../backend/src/"+name);
   require.cache[path]={loaded:true,exports:new Proxy({},{get:()=>()=>{}})};
 }
 const express=require("../backend/node_modules/express"),app=express();
 app.use("/api/evidence",require("../backend/src/routes/evidenceRoutes"));
 const server=app.listen(0,"127.0.0.1");
 await require("events").once(server,"listening");
 try{
   const result=await fetch("http://127.0.0.1:"+server.address().port+"/api/evidence/synthetic/preview");
   assert.equal(result.status,401);
   assert.equal(calls,0);
 }finally{server.close()}
});
test("preview component has no drag source and clears on session changes",()=>{
 const src=fs.readFileSync("frontend/src/components/AccountTools.jsx","utf8").split("export function Preview")[1];
 assert.doesNotMatch(src,/<img|data:image|createObjectURL|toDataURL/);
 for(const guard of ["<canvas","draggable={false}","onDragStartCapture","visibilitychange","pagehide","storage","abort()","bitmap.close()"])
   assert.ok(src.includes(guard),guard);
});
