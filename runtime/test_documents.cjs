const test=require("node:test"),assert=require("node:assert/strict");
const lib=import("../frontend/src/components/documents.mjs");
test("CSV keeps multiline cells, embedded quotes and literal formulas",async()=>{
  const {csv}=await lib;
  assert.deepEqual(csv('a,"b,c","say ""hi"""\r\n=1+2,"multi\nline",'),[["a","b,c",'say "hi"'],["=1+2","multi\nline",""]]);
  assert.throws(()=>csv('a,"open'));
});
test("tree keeps duplicate keys and exact integer text",async()=>{
  const {tree}=await lib;
  const obj=tree('{"id":99999999999999999999,"id":[true,null,{"x":"a,b"}]}');
  assert.equal(obj.children.length,2);
  assert.equal(obj.children[0].token,"99999999999999999999");
  assert.equal(obj.children[1].children[2].children[0].token,'"a,b"');
  assert.throws(()=>tree('{"truncated":'));
  assert.throws(()=>tree("[".repeat(40)+"]".repeat(40)));
});
test("search is literal and indicator counts retain repeated addresses",async()=>{
  const {ranges,indicators}=await lib;
  assert.deepEqual(ranges("A.*b a.*B","a.*b"),[0,5]);
  const hits=indicators("test@example.org https://example.org 255.0.0.1 255.0.0.1 256.0.0.1");
  assert.deepEqual(hits.map(h=>h.count),[1,1,2]);
});
