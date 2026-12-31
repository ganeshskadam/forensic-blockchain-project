import {invalid,pending,filterRegistry} from "./registry.mjs";
import {screening} from "./screening.mjs";

export function reviewState(row){
  if(invalid(row))return "Invalid hash";
  if(pending(row))return "Pending";
  return screening(row).review?"Review":"Screened";
}

export function queueCounts(rows){
  return [["attention","Needs review"],["allAI","AI indicators"],["mismatch","Format mismatch"],
    ["pending","Unscreened"],["invalid","Invalid hash"]].map(([mode,label])=>({
      label,mode,count:filterRegistry(rows,[],{mode}).length
    }));
}

export function choices(rows,query){
  const term=query.trim().toLowerCase();
  return filterRegistry(rows,[],{query}).sort((a,b)=>
    Number(String(b.evidence_id).toLowerCase()===term)-Number(String(a.evidence_id).toLowerCase()===term));
}

export function caseChoices(cases,q){
  const words=q.toLowerCase().trim().split(/\s+/);
  return cases.filter(row=>words.every(t=>[row.case_number,row.title,row.case_id].join(" ").toLowerCase().includes(t)));
}
