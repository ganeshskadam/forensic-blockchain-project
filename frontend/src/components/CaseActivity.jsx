import {useEffect,useState} from "react";
import {Link} from "react-router-dom";
import api from "../api/axiosClient";

export default function CaseActivity({id,record}){
  const [version,refresh]=useState(0),[data,setData]=useState(null);
  const [type,filter]=useState("All"),[limit,show]=useState(8);
  useEffect(()=>{
    const ctrl=new AbortController();
    setData(null);
    api.get("/cases/"+encodeURIComponent(id)+"/timeline",{signal:ctrl.signal})
      .then(({data})=>{if(!ctrl.signal.aborted)setData(data)})
      .catch(()=>{if(!ctrl.signal.aborted)setData(false)});
    return ()=>ctrl.abort();
  },[id,version]);
  const rows=(data?.events||[]).filter(r=>type==="All"||type===r.category);
  function printReport(){
    const frame=document.createElement("iframe");
    frame.style.cssText="position:fixed;width:1px;height:1px;border:0;left:-5px";
    document.body.appendChild(frame);
    const doc=frame.contentDocument;
    function line(tag,value){
      const el=doc.createElement(tag);el.textContent=value;doc.body.appendChild(el);
    }
    doc.title="Case activity";
    line("style","body{font:12pt/1.5 sans-serif;color:#172726;overflow-wrap:anywhere}p{break-inside:avoid;border-bottom:1px solid #ccd5d4;padding-bottom:8px}");
    line("h1",record.case_number+" · "+record.title);
    line("p","Status "+record.status+" · Priority "+(record.review_priority||"normal")+" · "+new Date().toISOString());
    line("p","Activity summary · "+type+" · "+rows.length+" matching events"+(data.more?" from latest 200":"")+". Times in UTC. Unencrypted working copy. Receipt verification is separate.");
    for(const r of rows)line("p",[r.event_time?new Date(r.event_time).toISOString():"Unknown date",r.category,r.title,r.evidence_id,r.actor!=null?"User #"+r.actor:null].filter(Boolean).join(" · "));
    frame.contentWindow.onafterprint=()=>frame.remove();
    setTimeout(()=>frame.remove(),120000);
    frame.contentWindow.print();
  }
  return <section className="r5activity">
    <div className="r5controls"><h2>Case timeline</h2>
      <select aria-label="Activity type" value={type} onChange={e=>{filter(e.target.value);show(8)}}>
        {["All","Case","Evidence","Screening","Custody"].map(t=><option key={t}>{t}</option>)}
      </select>
      <button disabled={!rows.length} onClick={printReport}>Print filtered summary</button>
      <button onClick={()=>refresh(v=>v+1)}>Refresh</button>
    </div>
    {data===null?<p>Loading activity…</p>:data===false?<p role="alert">Unable to load this timeline. Refresh to retry.</p>:<>
      <p>{data.more?"Latest 200 events":"Latest first"} · {rows.length} matching · Times shown in your browser’s time zone</p>
      <ol>{rows.slice(0,limit).map((r,i)=><li key={i}>
        <time>{r.event_time?new Date(r.event_time).toLocaleString():"Time unavailable"}</time>
        <span>{r.category}</span><strong>{r.title.replaceAll("_"," ")}</strong>
        {r.evidence_id&&<Link to={"/evidence?case="+id+"&id="+encodeURIComponent(r.evidence_id)}>{r.evidence_id} ↗</Link>}
        {r.actor!=null&&<small>User #{r.actor}</small>}
      </li>)}</ol>
      {rows.length>limit&&<button onClick={()=>show(limit+20)}>Show older events</button>}
    </>}
  </section>
}
