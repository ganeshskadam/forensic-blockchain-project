// Saved module counts have different units. Do not add them or infer missing values.
export function overview(modules){
  const sections=[];
  for(const {name,details} of modules){
    if(!details)continue;
    const metrics=new Map(details.metrics.map(m=>[m.key,m.value]));
    const classes=new Map(details.classifications.map(m=>[m.key,m.value]));
    function add(title,rows){
      const items=rows.map(([label,key,total,source=metrics])=>{
        const value=source.get(key),denominator=metrics.get(total);
        if(!/^\d+$/.test(value) || (total && (!/^\d+$/.test(denominator) || +value>+denominator)))return null;
        return {label,value:total?value+" / "+denominator:String(value)};
      }).filter(Boolean);
      if(items.length)sections.push({title,items});
    }
    if(name==="Historical Evidence Integrity"){
      add("Files and current local chain",[
        ["Physical hashes verified","physical_hashes_verified","database_evidence"],
        ["Current blockchain hashes verified","current_blockchain_hashes_verified","database_evidence"],
        ["Current receipts verified","current_receipts_verified","database_evidence"],
        ["Invalid legacy records","INVALID_LEGACY_EVIDENCE",null,classes],
        ["File integrity failures","FILE_INTEGRITY_FAILED",null,classes]]);
      add("Original registration history",[
        ["Original receipts verified","original_receipts_verified","database_evidence"],
        ["Transaction references needing review","TRANSACTION_REFERENCE_REVIEW",null,classes]]);
    }
    if(name==="Custody Integrity")add("Custody history",[
      ["Event hashes verified","event_hashes_verified","database_custody"],
      ["Receipts verified","receipts_verified","database_custody"],
      ["Timestamp reviews","timestamp_review"],["Other reviews","other_review"]]);
    if(name.endsWith("Journal"))add(name,[
      ["Records needing review","requires_review","journal_records"],
      ["Failed checks","failed_checks","total_checks"]]);
    if(name==="AI Analysis Consistency")add("Screening follow-up",[
      ["Missing screening · eligible for review","missing_analysis_eligible"],
      ["Missing screening · blocked","missing_analysis_blocked"],
      ["Existing analyses needing an integrity review","analysis_integrity_review"],
      ["Legacy format reviews","LEGACY_FORMAT_REVIEW",null,classes]]);
  }
  return sections;
}
