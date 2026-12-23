const actions=new Map([
  ["verify:authentic",["match","Integrity match"]],
  ["verify:integrity_match",["match","Integrity match"]],
  ["verify:tampered",["warning","Legacy verification warning"]],
  ["verify:file_mismatch",["warning","File hash mismatch"]],
  ["verify:chain_unmatched",["warning","Chain not confirmed"]],
  ["preview",["preview","Evidence preview"]],
  ["audit_report_download",["report","Audit report downloaded"]],
  ["investigation_report",["report","Investigation report"]]
]);
export const kind=action=>actions.get(action)?.[0]||"other";
export const label=action=>actions.get(action)?.[1]||action||"Unknown event";
export function auditView(rows,category,search,page){
  const query=search.trim().toLowerCase();
  const matches=rows.filter(row=>{
    if(category&&kind(row.action)!==category)return false;
    return !query||[row.log_id,row.evidence_id,row.email,row.full_name,row.action,label(row.action),
      row.ip_address,row.accessed_at].join(" ").toLowerCase().includes(query);
  });
  const pages=Math.max(1,Math.ceil(matches.length/25));
  const current=Math.min(page,pages);
  const warnings=rows.filter(row=>kind(row.action)==="warning");
  return {pages,current,records:matches.slice((current-1)*25,current*25),count:matches.length,
    warnings:warnings.length,distinct:new Set(warnings.map(r=>r.evidence_id).filter(x=>x!=null)).size,
    success:rows.filter(r=>kind(r.action)==="match").length};
}
