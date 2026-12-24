const test=require("node:test"),assert=require("node:assert/strict");
const modulePath="../frontend/src/components/spectrum.mjs";
test("quiet regions include ending silence and exclude brief pauses",async()=>{
  const {inspect}=await import(modulePath);
  const s=new Float32Array(1000).fill(.2);
  s.fill(0,0,280);s.fill(0,400,700);s.fill(0,700);
  assert.deepEqual(inspect(s,1000).quiet,[[.4,1]]);
  assert.deepEqual(inspect(new Float32Array(300),1000).quiet,[[0,.3]]);
});
test("RMS and peaks stay independent for each channel",async()=>{
  const {inspect}=await import(modulePath);
  const a=inspect(new Float32Array(500).fill(-.5),1000);
  assert.equal(a.rms,.5);assert.equal(a.peak,.5);assert.equal(a.quiet.length,0);
  assert.equal(inspect(new Float32Array(500),1000).rms,0);
});
test("FFT maps a repeating numeric fixture into the expected bin",async()=>{
  const {spectrum}=await import(modulePath);
  const x=Float32Array.from({length:1536},(_,i)=>[0,.5,0,-.5][i%4]);
  const {values,height}=spectrum(x);
  const col=values.slice(3*height,4*height);
  assert.equal(col.indexOf(Math.max(...col)),128);
  assert.ok(Math.abs(col[128]+6.0206)<.01);
  assert.ok(spectrum(new Float32Array(30)).values.every(v=>v===-120));
});
