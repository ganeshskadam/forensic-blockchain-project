import {Link} from "react-router-dom";
import {useEffect,useState} from "react";
import {bucket,buckets,markers} from "./inspect13.mjs";

export function Distribution({rows}){
 const counts=rows.reduce((c,r)=>{const k=bucket(r);c[k]=(c[k]||0)+1;return c},{});
 return <section className="dist13"><div><h2>Latest screening by record</h2>
 <small>Each record appears once. Invalid hashes take priority. Version counts use saved results.</small></div>
 <div className="bands13">{buckets.map(([key,label,tip])=><Link key={key} title={tip} to={"/evidence?mode="+key}>
 <span>{label}</span><strong>{counts[key]||0}</strong><i><i style={{width:100*(counts[key]||0)/(rows.length||1)+"%"}}/></i></Link>)}</div></section>
}
export function Jump13({id}){
 return <nav className="jump13" aria-label="Use this record">{["custody","verification","reports"].map(page=>
 <Link key={page} to={"/"+page} state={{record13:id}}>{page} ↗</Link>)}</nav>
}
export function Seek13({latest,file,player}){
 const [duration,D]=useState(0),[pick,P]=useState(null);
 const video=file.mime==="video/mp4";
 const points=markers(latest,file.verifiedHash,video);
 useEffect(()=>{
   const el=player.current;if(!el)return;
   const read=()=>D(Number.isFinite(el.duration)?Math.min(15,el.duration):0);
   read();el.addEventListener("durationchange",read);el.addEventListener("loadedmetadata",read);
   return ()=>{el.removeEventListener("durationchange",read);el.removeEventListener("loadedmetadata",read)};
 },[player,file]);
 if(!points.length)return null;
 return <section className="seek13"><b>Inspection points · #{latest.analysis_id}</b>
 <p>Approximate track times. {video?"Muted preview at 20 fps. Frame labels refer to the source track.":"Paired times mark matching segments."} Points beyond the preview are disabled.</p>
 <div className="axis13">{points.map(({t},i)=>t<duration&&<i key={i} style={{left:100*t/duration+"%"}}/>)}</div>
 {points.map(({label,t,detail},i)=><button type="button" key={i} title={detail} disabled={t>=duration} aria-pressed={pick===i} onClick={()=>{
 const el=player.current;if(!el||!(t<el.duration))return;el.pause();el.currentTime=t;P(i);
 }}>{video?label+" · ":""}{t.toFixed(3)} s</button>)}
 {points[pick]&&<p role="status">{points[pick].label} · {points[pick].detail}</p>}</section>
}
export function Checks13({result}){
 return <div className="checks13">{[["File matches registration",result.file_matches_registration],["Local blockchain confirms match",result.chain_match]].map(([label,ok])=>
 <div key={label}>{label}<strong data-ok={String(ok)}>{ok===true?"Confirmed":ok===false?"Unconfirmed":"Not checked"}</strong></div>)}</div>
}
