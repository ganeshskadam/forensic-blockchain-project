const test=require("node:test"),assert=require("node:assert/strict");
const lib=import("../frontend/src/components/regions.mjs");
function fixture(o=1){
 const hash="a".repeat(64), w=o>=5?100:200,h=o>=5?200:100;
 const row={analyzed_sha256:hash,expert_rules:{category:"image",image_grid:{width:100,height:50,source:[200,100],orientation:o},
  review_points:[{boxes:[[10,5,20,10],[50,25,0,0]]}]}};
 return [row,{width:200,height:100,verifiedHash:hash,orientation:o,frame:[(640-w)/2,0,w,h]},{width:640,height:h+30}];
}
test("Eight EXIF orientations with padding and a centre marker",async()=>{
 const {regions}=await lib;
 const origins=[[240,10],[360,10],[360,70],[240,70],[280,20],[340,20],[340,140],[280,140]];
 origins.forEach(([x,y],i)=>{
   const [a,b]=regions(...fixture(i+1))[0].boxes;
   assert.deepEqual(a.map(Math.round),[x,y,...(i<4?[40,20]:[20,40])]);
   assert.deepEqual(b,[320,i<4?50:100,0,0]);
 });
});
test("Missing, mismatched and legacy metadata suppress marks",async()=>{
 const {regions}=await lib;
 for(const alter of [(r)=>delete r.analyzed_sha256,(r,i)=>i.verifiedHash="f".repeat(64),
  (r,i)=>i.orientation=2,(r,i)=>i.width=56,(r,i,c)=>c.height++,
  r=>delete r.expert_rules.image_grid,r=>r.expert_rules.review_points[0].boxes[0][2]=200]){
   const args=fixture();alter(...args);assert.deepEqual(regions(...args),[]);
 }
});
test("Viewer rotation is applied around the output centre",async()=>{
 const {outline}=await lib;
 const calls=[];
 const ctx=new Proxy({},{get:(_,key)=>(...args)=>calls.push([key,...args])});
 outline(ctx,{width:130,height:640},{width:640,height:130},90,[[10,2,20,30]]);
 assert.deepEqual(calls.slice(1,4),[["translate",65,320],["rotate",Math.PI/2],["translate",-320,-65]]);
 assert.equal(calls.at(-1)[0],"restore");
});
