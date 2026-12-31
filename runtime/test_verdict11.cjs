const test=require("node:test"),assert=require("node:assert/strict");
const logic=import("../frontend/src/components/screening.mjs");
const registry=import("../frontend/src/components/registry.mjs");
const rules={status:"REVIEW_REQUIRED",earlier_creation:true,earlier_ai:true,origin:"UNDETERMINED",findings:[{code:"PNG_EARLIER_AI"}]};
const sample={file_name:"image.png",ai_result:"NO_OBVIOUS_ISSUES_DETECTED",sha256_hash:"f".repeat(64),
  ai_details:{risk_score:0,forensic_analysis:{expert_rules:rules}}};
test("Report 93 has one consistent headline and keeps the zero score",async()=>{
 const {screening}=await logic;
 const before=JSON.stringify(sample);
 const a=screening(sample);
 assert.equal(a.label,"AI generation declared in history");
 assert.equal(a.review,true);
 assert.equal(a.score,0);
 assert.deepEqual(a,screening({expert_rules:rules,score:0,ai_result:sample.ai_result}));
 assert.equal(JSON.stringify(sample),before);
});
test("Queue counts one file even with multiple reasons",async()=>{
 const {overview,filterRegistry}=await registry;
 const rows=[{...sample,sha256_hash:"invalid"},sample];
 assert.equal(overview(rows).alerts,2);
 for(const mode of ["attention","allAI","earlierAI"])assert.equal(filterRegistry(rows,[],{mode}).length,2);
 assert.equal(filterRegistry(rows,[],{query:"declared history"}).length,2);
});
test("Structural mismatch stays visible alongside AI metadata",async()=>{
 const {screening}=await logic;
 const result=screening({...sample,consistency:"MISMATCH"});
 assert.equal(result.items[1].label,"File format mismatch");
});
test("Editing indicators preserve uncertainty",async()=>{
 const {screening}=await logic;
 for(const [code,label] of [["WAVEFORM_STEP","Abrupt waveform change"],["LOCAL_RESIDUAL","Local texture difference detected"],["FRAME_RETURN","Brief visual change and return"],["LATER_SAVE","Later save recorded"]]){
 const result=screening({expert_rules:{findings:[{code}],status:code==="LATER_SAVE"?"NO_RULE_FLAGS":"REVIEW_REQUIRED"}});
 assert.equal(result.label,label);
 assert.equal(result.ai,false);
 }
});
test("Filename alone cannot trigger AI attribution and unknown coverage is separate",async()=>{
 const {screening}=await logic;
 assert.equal(screening({file_name:"Gemini_generated.png",ai_result:sample.ai_result}).ai,false);
 assert.equal(screening({expert_rules:{status:"INCONCLUSIVE"}}).label,"Incomplete screening");
 assert.equal(screening({}).label,"Screening pending");
});
test("Report 95 keeps a texture lead without claiming manipulation",async()=>{
 const {screening}=await logic;
 const {filterRegistry}=await registry;
 const row={...sample,ai_details:{risk_score:0,forensic_analysis:{expert_rules:{
   category:"image",status:"REVIEW_REQUIRED",findings:[{code:"CAMERA_TAGS"},{code:"LOCAL_RESIDUAL"},{code:"TEXTURE_SPREAD"}]
 }}}};
 const result=screening(row);
 assert.equal(result.label,"Local texture difference detected");
 assert.equal(result.review,true);
 assert.equal(result.ai,false);
 assert.equal(result.score,0);
 for(const mode of ["attention","imageReview"])assert.equal(filterRegistry([row],[],{mode}).length,1);
 assert.equal(filterRegistry([row],[],{mode:"edits"}).length,0);
});
test("Repeated tiles are reported as a pattern",async()=>{
 const {screening}=await logic;
 assert.equal(screening({expert_rules:{findings:[{code:"MATCHED_AREAS"}]}}).label,"Repeated image regions detected");
});
test("Identical registered hashes retain independent screening versions",async()=>{
 const {versionInfo,screening}=await logic;
 const {filterRegistry}=await registry;
 const legacy={...sample,ai_details:null};
 const older={...sample,ai_details:{engine_version:"2.3.0"}};
 const current={...sample,ai_details:{engine_version:"2.4.0",forensic_analysis:{expert_rules:{version:"rules-1.6",findings:[{code:"GEOMETRIC_REPEAT"}]}}}};
 const rows=[legacy,older,current,{file_name:"pending.png"}];
 assert.deepEqual(filterRegistry(rows,[],{mode:"older"}),[legacy,older]);
 assert.deepEqual(filterRegistry(rows,[],{mode:"geometry"}),[current]);
 assert.equal(versionInfo(current).older,false);
 assert.equal(screening(current).review,true);
 assert.equal(screening(current).ai,false);
});
test("Audio findings include video soundtracks without assigning AI origin",async()=>{
 const {screening}=await logic;
 const {filterRegistry}=await registry;
 const row={...sample,file_name:"video.mov",ai_details:{forensic_analysis:{expert_rules:{findings:[{code:"SHORT_GAP"},{code:"BED_CHANGE"}],status:"REVIEW_REQUIRED"}}}};
 assert.deepEqual(filterRegistry([sample,row],[],{mode:"audioReview"}),[row]);
 assert.equal(screening(row).ai,false);
 assert.equal(screening(row).label,"Brief audio interruption");
});

test("Report 101 retains repeated audio for review without an editing claim",async()=>{
 const {screening}=await logic;
 const {filterRegistry}=await registry;
 const r={status:"REVIEW_REQUIRED",category:"audio",findings:[{code:"REPEATED_AUDIO",review:true}]};
 const row={...sample,file_name:"normal.mp3",ai_details:{risk_score:0,forensic_analysis:{expert_rules:r}}};
 const result=screening(row);
 assert.equal(result.label,"Repeated audio detected");
 assert.equal(result.score,0);
 assert.equal(result.review,true);
 assert.equal(result.ai,false);
 assert.equal(screening({expert_rules:r}).label,result.label);
 for(const mode of ["audioReview","attention"])assert.equal(filterRegistry([row],[],{mode}).length,1);
 assert.equal(filterRegistry([row],[],{mode:"edits"}).length,0);
});
test("Repeated audio does not hide a separate transition",async()=>{
 const {screening}=await logic;
 const result=screening({expert_rules:{findings:[{code:"REPEATED_AUDIO"},{code:"AUDIO_TRANSITION"}]}});
 assert.deepEqual(result.items.map(i=>i.label),["Spectral and level change","Repeated audio detected"]);
});
test("Video filter separates repeated motion from AI claims",async()=>{
 const {filterRegistry}=await registry;
 const {screening}=await logic;
 const row={...sample,ai_details:{forensic_analysis:{expert_rules:{findings:[{code:"VIDEO_REPEAT"}],status:"REVIEW_REQUIRED"}}}};
 assert.deepEqual(filterRegistry([sample,row],[],{mode:"videoReview"}),[row]);
 assert.equal(screening(row).items[0].label,"Repeated video sequence");
 assert.ok(!screening(row).ai);
});
test("Similar motion is reviewable without declaring AI use",async()=>{
 const {filterRegistry}=await registry;
 const {screening}=await logic;
 const row={...sample,file_name:"clip.mp4",ai_details:{forensic_analysis:{expert_rules:{
   findings:[{code:"VIDEO_SIMILAR",review:true}],status:"REVIEW_REQUIRED"}}}};
 assert.deepEqual(filterRegistry([sample,row],[],{mode:"videoReview"}),[row]);
 assert.equal(screening(row).label,"Similar video sequences detected");
 assert.ok(screening(row).review&&!screening(row).ai);
});
