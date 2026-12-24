import {filterRegistry} from "./registry.mjs";
export function quickMatches(data,query){
  if(!data)return {cases:[],rows:[]};
  const terms=query.trim().toLowerCase().split(/\s+/);
  const cases=data.cases.filter(c=>terms.every(t=>[c.case_id,c.case_number,c.title].join(" ").toLowerCase().includes(t)));
  return {cases,rows:filterRegistry(data.rows,data.cases,{query})};
}
