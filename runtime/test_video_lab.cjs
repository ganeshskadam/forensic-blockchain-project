const test=require("node:test"),assert=require("node:assert/strict");
test("dark ranges include isolated frames and trailing intervals",async()=>{
  const {regions}=await import("../frontend/src/components/videoMarkers.mjs");
  assert.deepEqual(regions([1,4,5,6,10,11]),[[1,1],[4,6],[10,11]]);
  assert.deepEqual(regions([]),[]);
});
test("scene peaks include threshold and frame seek clamps",async()=>{
  const {changes,clamp}=await import("../frontend/src/components/videoMarkers.mjs");
  assert.deepEqual(changes([0,19,0,20,20,0,90]),[3,6]);
  assert.equal(clamp(-1,10),0);assert.equal(clamp(10,10),9);
});
