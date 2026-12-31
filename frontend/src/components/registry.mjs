import {bucket,buckets} from "./inspect13.mjs";
import {screening,versionInfo} from "./screening.mjs";
import {suggestedName} from "./filename.mjs";
export const invalid = e=>!/^[a-f0-9]{64}$/i.test(e.sha256_hash||"");
export const pending = e=>!e.ai_result || String(e.ai_result).toUpperCase()==="PENDING";
export function filterRegistry(rows,cases,{query="",caseId="",mode="",order="",ext=""}) {
  const labels=new Map(cases.map(c=>[String(c.case_id),[c.case_number,c.title]]));
  const terms=query.toLowerCase().trim().split(/\s+/);
  const result=rows.filter(e=>{
    const rules=e.ai_details?.forensic_analysis?.expert_rules;
    const finding=screening(e);
    if(buckets.some(([key])=>key===mode)&&bucket(e)!==mode)return false;
    if(mode==="older"&&!versionInfo(e).older)return false;
    if(mode==="videoReview"&&!rules?.findings?.some?.(x=>["FRAME_RETURN","REPEATED_MOTION","VIDEO_REPEAT","VIDEO_SIMILAR","VIDEO_DARK","STILL_RUN","SCENE_STEP","FRAME_TIMING","AV_DURATION","AV_START_TIME"].includes(x?.code)))return false;
    if(mode==="audioReview"&&!rules?.findings?.some?.(x=>["WAVEFORM_STEP","AUDIO_GAIN_REPEAT","REPEATED_AUDIO","AUDIO_TRANSITION","SHORT_GAP","BED_CHANGE","NEAR_CLIPPING"].includes(x?.code)))return false;
    if(mode==="geometry"&&!rules?.findings?.some?.(x=>x?.code==="GEOMETRIC_REPEAT"))return false;
    if(mode==="allAI"&&!finding.ai)return false;
    if(mode==="imageReview"&&!rules?.findings?.some?.(x=>["GEOMETRIC_REPEAT","RECTANGULAR_EDGE","NOISE_CLUSTER","LEVEL_COPY","JPEG_CLUSTER","LOCAL_RESIDUAL","MATCHED_AREAS","REPEATED_TILES"].includes(x?.code)))return false;
    if(mode==="edits"&&!finding.items.some(x=>x.label.startsWith("Matching regions")||x.label.startsWith("Possible ")||x.label==="Repeated image regions detected"||x.label==="Document revisions recorded"))return false;
    if(mode==="mismatch"&&!finding.mismatch)return false;
    if(mode==="earlierAI"&&!rules?.earlier_ai)return false;
    if(mode==="generation"&&rules?.origin!=="AI_GENERATION_METADATA_FOUND")return false;
    if(mode==="rules"&&!["REVIEW_REQUIRED","INCONCLUSIVE"].includes(rules?.status))return false;
    if(ext&&extension(e)!==ext)return false;
    if(caseId && String(e.case_id)!==caseId) return false;
    if(mode==="attention"&&!invalid(e)&&!pending(e)&&!finding.review)return false;
    if(mode==="invalid"&&!invalid(e) || mode==="pending"&&!pending(e) || mode==="screened"&&pending(e)) return false;
    const text=[e.evidence_id,e.file_name,suggestedName(e.file_name),e.sha256_hash,e.case_id,
      ...(labels.get(String(e.case_id))||[]),...finding.items.map(x=>x.label),e.ai_result,rules?.origin?.replaceAll("_"," "),rules?.status?.replaceAll("_"," "),e.blockchain_tx_hash].join(" ").toLowerCase();
    return terms.every(t=>text.includes(t));
  });
  if(order==="name") result.sort((a,b)=>String(a.file_name).localeCompare(String(b.file_name)));
  if(order==="old") result.reverse();
  return result;
}

export function overview(rows){
  const groups=new Map();
  let both=0,alerts=0;
  for(const row of rows){
    if(invalid(row)||pending(row)||screening(row).review)alerts++;
    if(invalid(row)&&pending(row))both++;
    const ext=extension(row);
    groups.set(ext,(groups.get(ext)||0)+1);
  }
  return {both,alerts,groups:[...groups].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))};
}

export const extension=e=>/\.([a-z0-9]{1,8})$/i.exec(e.file_name||"")?.[1]?.toUpperCase()||"Other";
export function windowRows(rows,current,size){
  const pages=Math.max(1,Math.ceil(rows.length/size));
  const page=Math.max(1,Math.min(current,pages));
  return {page,pages,items:rows.slice((page-1)*size,page*size)};
}
