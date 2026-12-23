import {suggestedName} from "./filename.mjs";
export const invalid = e=>!/^[a-f0-9]{64}$/i.test(e.sha256_hash||"");
export const pending = e=>!e.ai_result || String(e.ai_result).toUpperCase()==="PENDING";
export function filterRegistry(rows,cases,{query="",caseId="",mode="",order="",ext=""}) {
  const labels=new Map(cases.map(c=>[String(c.case_id),[c.case_number,c.title]]));
  const terms=query.toLowerCase().trim().split(/\s+/);
  const result=rows.filter(e=>{
    if(ext&&extension(e)!==ext)return false;
    if(caseId && String(e.case_id)!==caseId) return false;
    if(mode==="attention"&&!invalid(e)&&!pending(e))return false;
    if(mode==="invalid"&&!invalid(e) || mode==="pending"&&!pending(e) || mode==="screened"&&pending(e)) return false;
    const text=[e.evidence_id,e.file_name,suggestedName(e.file_name),e.sha256_hash,e.case_id,
      ...(labels.get(String(e.case_id))||[]),e.ai_result,e.blockchain_tx_hash].join(" ").toLowerCase();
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
    if(invalid(row)||pending(row))alerts++;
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
