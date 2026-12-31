export const buckets=[
 ["v13","2.11.0","Version reported by latest result"],
 ["prior13","Earlier or unknown","Saved result with another or unknown engine"],
 ["waiting13","No result","Valid hash format, awaiting screening"],
 ["blocked13","Invalid hash","Includes records with old results"]
];
export function bucket(row){
 if(!/^[a-f\d]{64}$/i.test(row.sha256_hash||""))return "blocked13";
 if(!row.ai_result||String(row.ai_result).toUpperCase()==="PENDING")return "waiting13";
 return (row.engine_version||row.ai_details?.engine_version)==="2.11.0"?"v13":"prior13";
}
export function markers(latest,hash,video){
 if(!/^[a-f\d]{64}$/i.test(hash||"")||hash.toLowerCase()!==String(latest?.analyzed_sha256).toLowerCase())return [];
 const points=latest?.expert_rules?.review_points;
 if(!Array.isArray(points))return [];
 const out=[];
 for(const p of points.slice(0,24)){
   const s=String(p?.where||"");
   const matches=video ? [...s.matchAll(/Track frame (\d+) · (\d+(?:\.\d+)?) s/g)] :
    /^(?:Near )?\d+(?:\.\d+)?(?:–\d+(?:\.\d+)?)? s(?: ↔ \d+(?:\.\d+)? s)?$/.test(s)?
    [...s.matchAll(/(?:^|Near |↔ )(\d+(?:\.\d+)?)(?= s|–)/g)]:[];
   for(const m of matches){
     const t=Number(m[video?2:1]);
     if(Number.isFinite(t))out.push({t,label:video?"Frame "+m[1]:s,detail:String(p.detail||"")});
   }
 }
 return out.sort((a,b)=>a.t-b.t);
}
