// Older reports store console tables. Never forward arbitrary stdout to the UI.
const journal="journal_records fully_verified requires_review total_checks passed_checks failed_checks";
const definitions=new Map([
  ["Historical Evidence Integrity",["SYSTEM PRESERVATION",
    "database_evidence blockchain_evidence registration_events physical_hashes_verified current_blockchain_hashes_verified current_receipts_verified original_receipts_verified database_blockchain_count_match registration_event_count_match",
    "Compare physical hashes and registered hashes first. Review historical receipts separately from the local replay."]],
  ["Custody Integrity",["CUSTODY AUDIT SUMMARY",
    "database_custody blockchain_custody custody_count_mismatches event_hashes_verified actions_verified transactions_verified receipts_verified sequences_verified timestamps_different timestamp_review other_review fully_verified",
    "Check event counts, hashes and order. Compare timestamp differences with the original custody records."]],
  ["Evidence Registration Journal",["REGISTRATION JOURNAL SUMMARY",journal+" completed_records",
    "Inspect registration references and the replay manifest before retrying a registration."]],
  ["Custody Transaction Journal",["CUSTODY JOURNAL SUMMARY",journal+" system_checks_passed system_checks_total",
    "Compare custody journal references with their replay receipts before retrying a transfer."]],
  ["AI Analysis Consistency",["AI CONSISTENCY AUDIT SUMMARY",
    "total_evidence analyzed_evidence missing_analysis missing_analysis_eligible missing_analysis_blocked total_analysis orphan_analysis consistent_screening analysis_integrity_review physical_evidence_verified legacy_screening legacy_test failed_checks",
    "Check original file integrity before screening. Keep blocked files out of verified screening. Multiple analyses may belong to one record."]]
]);
const classes=new Set(("FULLY_VERIFIED INVALID_LEGACY_EVIDENCE FILE_INTEGRITY_FAILED HISTORICAL_RECEIPT_UNAVAILABLE "+
  "BLOCKCHAIN_VERIFICATION_FAILED BLOCKCHAIN_HASH_MISMATCH TRANSACTION_REFERENCE_REVIEW REVIEW_REQUIRED "+
  "LEGACY_TEST_REVIEW LEGACY_FORMAT_REVIEW CONSISTENCY_REVIEW EVIDENCE_INTEGRITY_REVIEW ORPHAN_ANALYSIS SCREENING_CONSISTENT").split(" "));

function table(lines,heading,allowed){
  const marker="=== "+heading+" ===";
  const start=lines.indexOf(marker);
  if(start<0||lines.lastIndexOf(marker)!==start)return [];
  const rows=new Map();
  for(const line of lines.slice(start+1,start+65)){
    if(line.startsWith("===")||line.startsWith("└"))break;
    const match=/^│\s*([A-Za-z_]+)\s*│\s*('[0-9]+'|[0-9]+|true|false)\s*│$/.exec(line);
    if(!match||!allowed.has(match[1]))continue;
    const [,key,value]=match;
    if(rows.has(key))return [];
    rows.set(key,value.replaceAll("'",""));
  }
  return Array.from(rows,([key,value])=>({key,value}));
}
function findings(module){
  const def=definitions.get(module.name);
  if(!def)return null;
  const [heading,keys,guide]=def;
  const lines=typeof module.stdout==="string"?module.stdout.split(/\r?\n/).map(x=>x.trim()):[];
  const metrics=table(lines,heading,new Set(keys.split(" ")));
  const allowed=module.name==="Custody Integrity" ? new Set([...classes,"REVIEW","TIMESTAMP_REVIEW"]) : classes;
  const classifications=table(lines,"CLASSIFICATION SUMMARY",allowed);
  const replay=heading.endsWith("JOURNAL SUMMARY")&&module.exit_code===2&&
    module.status==="REVIEW_REQUIRED"&&lines.includes("REVIEW_REQUIRED: replica events verified, historical findings retained.");
  return {metrics,classifications,guide,replay};
}
module.exports={findings};
