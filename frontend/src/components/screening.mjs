// Presentation only. Keep the stored structural assessment and evidence hash intact.
export function screening(row={}) {
  const data=row.ai_details||row.analysis_details||{};
  const f=data.forensic_analysis||{};
  const r=row.expert_rules||f.expert_rules||{};
  const codes=new Set(Array.isArray(r.findings)?r.findings.map(x=>x?.code):[]);
  const has=(...names)=>names.some(n=>codes.has(n));
  const mismatch=has("FORMAT_CONFLICT","DECODER_CONFLICT")||
    (row.consistency||f.metadata_assessment?.file_type_consistency)==="MISMATCH";
  const ai=r.earlier_creation||r.earlier_ai||r.origin==="AI_GENERATION_METADATA_FOUND";
  const items=[];
  function add(label,tone="review"){items.push({label,tone});}
  if(has("GENERATION_C2PA_CREATED"))add("AI generation declared · unverified","ai");
  else if(has("GENERATION_C2PA_COMPONENT"))add("AI-derived material declared · unverified","ai");
  else if(r.earlier_creation)add("AI generation declared in history","ai");
  else if(r.earlier_ai)add("AI use declared in history","ai");
  else if(ai)add("AI generation metadata found","ai");
  if(mismatch)add("File format mismatch");
  if(has("GEOMETRIC_REPEAT"))add("Matching regions after geometric alignment");
  else if(has("MATCHED_AREAS","REPEATED_TILES"))add("Repeated image regions detected");
  if(has("LEVEL_COPY"))add("Similar regions at different brightness");
  if(has("NOISE_CLUSTER"))add("Local image detail differs");
  if(has("JPEG_CLUSTER"))add("Uneven JPEG recompression response");
  if(has("LOCAL_RESIDUAL"))add("Local texture difference detected","partial");
  if(has("WAVEFORM_STEP"))add("Abrupt waveform change");
  if(has("AUDIO_TRANSITION"))add("Spectral and level change");
  if(has("AUDIO_GAIN_REPEAT"))add("Matching audio at different levels");
  if(has("REPEATED_AUDIO"))add("Repeated audio detected","info");
  if(has("SHORT_GAP"))add("Brief audio interruption");
  if(has("BED_CHANGE"))add("Background sound changed");
  if(has("VIDEO_REPEAT","REPEATED_MOTION"))add("Repeated video sequence");
  if(has("VIDEO_SIMILAR"))add("Similar video sequences detected");
  if(has("FRAME_RETURN"))add("Brief visual change and return");
  if(has("FRAME_TIMING"))add("Unusual frame timing");
  if(has("TRACKED_CHANGE_ELEMENT_COUNT"))add("Document revisions recorded");
  const structural=String(row.ai_result||"").toUpperCase();
  const flagged=["REVIEW_REQUIRED","SUSPICIOUS","POSSIBLE_AI_GENERATED"].includes(structural);
  if(flagged&&!mismatch)add("Structural screening requires review");
  if(!items.length&&r.status==="REVIEW_REQUIRED")add("Screening findings to review");
  if(r.status==="INCONCLUSIVE"||r.coverage_status==="PARTIAL")add("Incomplete screening","partial");
  if(has("DATE_ORDER"))add("Modification precedes creation");
  if(has("PDF_OFFSET"))add("Unexpected PDF offset");
  if(has("PDF_REVISIONS"))add("Multiple PDF end markers","info");
  if(has("LOG_ORDER"))add("Entry timestamps out of order");
  if(has("LATER_SAVE"))add("Later save recorded","info");
  if(!items.length){
    if(r.status==="NO_RULE_FLAGS")add("No additional rule flags","clear");
    else if(!structural||structural==="PENDING")add("Screening pending","partial");
    else if(structural==="NO_OBVIOUS_ISSUES_DETECTED")add("No structural issues flagged","info");
    else add(structural.replaceAll("_"," "),"info");
  }
  const review=r.status==="REVIEW_REQUIRED"||has("REPEATED_AUDIO")||items.some(x=>["review","ai","partial"].includes(x.tone));
  return {...items[0],items,review,mismatch,ai:!!ai,score:row.score??data.risk_score};
}

export function versionInfo(row){
  const details=row.ai_details||{};
  const engine=row.engine_version||details.engine_version;
  const rules=(row.expert_rules||details.forensic_analysis?.expert_rules)?.version;
  if(!row.ai_result||row.ai_result==="PENDING")return {label:"",older:false};
  const label=engine?"Engine "+engine:"Legacy · version unknown";
  const older=!engine||/^2\.[0-3]\./.test(engine)||/^1\./.test(engine);
  return {label:label+(rules?" · "+rules:""),older};
}
