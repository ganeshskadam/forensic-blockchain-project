import {Distribution} from "../components/Inspect13";
import {reviewState,queueCounts} from "../components/workspace12.mjs";
import {useEffect,useState,useRef} from 'react';
import {Link} from 'react-router-dom';
import {FolderOpen,Files,Clock,ShieldAlert,RefreshCw,ArrowUpRight,ChevronRight,FileSearch,ChartNoAxesColumn} from 'lucide-react';
import {getCases} from '../api/cases';
import {getEvidence} from '../api/evidence';
import {invalid,pending,overview} from '../components/registry.mjs';
import EvidenceName from '../components/EvidenceName';

export default function Dashboard(){
  const [data,setData]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState(false);
  const [expanded,expand]=useState(false);
  const sequence=useRef(0);
  async function load(){
    const n=++sequence.current;
    setBusy(true);
    try{
      const [c,e]=await Promise.all([getCases(),getEvidence()]);
      if(!Array.isArray(c.data)||!Array.isArray(e.data)) throw Error();
      if(n===sequence.current){
        setData({cases:c.data,rows:e.data,time:new Date().toLocaleTimeString()});
        setError(false);
      }
    }catch{if(n===sequence.current){setData(null);setError(true)}}
    finally{if(n===sequence.current)setBusy(false)}
  }
  useEffect(()=>{
    const refresh=()=>{if(!document.hidden)load()};
    load();
    const timer=setInterval(refresh,60000);
    window.addEventListener("focus",refresh);
    return ()=>{sequence.current++;clearInterval(timer);window.removeEventListener("focus",refresh)};
  },[]);
  const {cases=[],rows=[],time}=data||{};
  const open=cases.filter(c=>c.status==="open").length;
  const waiting=rows.filter(pending).length;
  const {both,alerts,groups}=overview(rows);
  const count=new Map(),screened=new Map();
  for(const e of rows)if(!pending(e))screened.set(e.case_id,(screened.get(e.case_id)||0)+1);
  for(const e of rows) count.set(e.case_id,(count.get(e.case_id)||0)+1);
  const pct=rows.length?Math.round(100*(rows.length-waiting)/rows.length):0;
  return <div className="work-home">
    <div className="work-head"><div><small>Dashboard</small><h1>Investigation overview</h1>
      <p>{busy?"Refreshing records…":time?"Updated "+time+" · Refreshes every minute":"Refresh to try again"}</p></div>
      <button className="ghost-button" disabled={busy} onClick={load}><RefreshCw size={16}/> Refresh</button></div>
    {error&&<p role="alert">Could not load records. Check your connection or sign in again.</p>}
    {data&&<>
      <div className="work-metrics">
        {[[FolderOpen,"Open cases",open,"/cases?status=open"],[Files,"Evidence",rows.length,"/evidence"],
          [Clock,"No saved result",waiting,"/evidence?mode=pending"],[ShieldAlert,"Invalid hash format",rows.filter(invalid).length,"/evidence?mode=invalid"]]
          .map(([Icon,label,n,to])=><Link key={label} to={to}><Icon size={21}/><ArrowUpRight size={16}/><span>{label}</span><strong>{n}</strong></Link>)}
      </div>
      <Distribution rows={rows}/>
      <section className="review12">
        <div><h2>Review queue</h2><small>Filters can overlap</small></div>
        {queueCounts(rows).map(({label,mode,count})=><Link key={mode} to={"/evidence?mode="+mode}>
          <strong>{count}</strong><span>{label}</span><ArrowUpRight size={14}/></Link>)}
      </section>
      <div className="rc-insights">
        <section>
          <h2><span><ChartNoAxesColumn size={19}/>Evidence by format</span>
            {groups.length>5&&<button aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?"Top five":"All "+groups.length+" formats"}</button>}
          </h2>
          {groups.slice(0,expanded?groups.length:5).map(([label,n],i)=><Link to={"/evidence?ext="+encodeURIComponent(label)} className="format10" key={label}>
            <span>{label}</span><div><i style={{width:(100*n/groups[0][1])+"%",background:["#58dfbf","#6fbafa","#a8a2fa","#f6bd74","#76d3eb"][i%5]}}/></div><b>{n}</b>
          </Link>)}
          {!groups.length&&<p>No files in your workspace.</p>}
        </section>
        <section aria-label="Review notifications">
          <h2><span><FileSearch size={19}/>Saved screening coverage</span><Link to="/evidence?mode=screened">View screened ↗</Link></h2>
          <div className="summary10">
            <Link className="ring10" to="/evidence?mode=screened" style={{"--arc":pct+"%"}} aria-label={(rows.length-waiting)+" screened of "+rows.length}>
              <div><b>{rows.length?pct+"%":"—"}</b><small>Screened</small></div>
            </Link>
            <div>
              {[[rows.length-waiting,"Screened","screened"],[waiting,"No saved result","pending"],[rows.filter(invalid).length,"Invalid hash format","invalid"]].map(([n,label,mode])=>
                <Link key={mode} className="queue10" to={"/evidence?mode="+mode}>{label}<b>{n}</b><ChevronRight size={14}/></Link>)}
            </div>
          </div>
          <p>{both>0?both+" with both missing screening and invalid hash format. ":""}The review queue contains {alerts} distinct records.</p>
        </section>
      </div>
      <div className="work-split">
        <section><h2>Recent cases <Link to="/cases">View all ({cases.length})</Link></h2>
          <div className="work-filters">{["open","closed","archived"].map(s=><Link key={s} to={"/cases?status="+s}>{s} · {cases.filter(c=>c.status===s).length}</Link>)}</div>
          {cases.slice(0,6).map(c=><Link className="work-row" key={c.case_id} to={"/cases/"+c.case_id}>
            <div><small>{c.case_number}</small><strong>{c.title}</strong></div><span>{count.has(c.case_id)?(screened.get(c.case_id)||0)+" / "+count.get(c.case_id)+" screened":"No files"}</span><b data-state={c.status}>{c.status||"Unknown"}</b></Link>)}
          {!cases.length&&<p>No cases available to you.</p>}
        </section>
        <section><h2>Recent evidence <Link to="/evidence">Registry ↗</Link></h2>
          <p>{rows.length-waiting} of {rows.length} records have screening results</p>
          <progress value={rows.length-waiting} max={rows.length||1} aria-label="Screened evidence"/>
          {rows.slice(0,6).map(e=><Link className="work-row" key={e.evidence_id} to={"/evidence?id="+encodeURIComponent(e.evidence_id)}>
            <div><small>Case {e.case_id} / {e.evidence_id}</small><strong><EvidenceName name={e.file_name}/></strong></div>
            <span className="state12" data-state={reviewState(e)}>{reviewState(e)}</span></Link>)}
          {!rows.length&&<p>No evidence available to you.</p>}
        </section>
      </div>
    </>}
  </div>
}
