const test=require("node:test"),assert=require("node:assert/strict");
test("preview histograms count all three channels independently",async()=>{
  const {histogram}=await import("../frontend/src/components/imageLab.mjs");
  const [r,g,b]=histogram([10,0,255,255,10,2,4,255]);
  assert.equal(r[10],2);assert.equal(g[0],1);assert.equal(b[255],1);
});
test("rotation maps display coordinates back to preview pixels",async()=>{
  const {pixel}=await import("../frontend/src/components/imageLab.mjs");
  for(const [angle,x,y] of [[0,1,2],[90,2,1],[180,1,2],[270,2,1]])
    assert.deepEqual(pixel(x,y,3,5,angle),[1,2]);
  assert.deepEqual(pixel(0,0,3,5,90),[0,4]);
  assert.deepEqual(pixel(0,0,3,5,270),[2,0]);
});
