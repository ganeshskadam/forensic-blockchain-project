import {useEffect,useState,useRef} from 'react';
import {Link} from 'react-router-dom';
import {FolderOpen,Files,Clock,ShieldAlert,RefreshCw,ArrowUpRight} from 'lucide-react';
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
  return <div className="work-home">
    <div className="work-head"><div><small>WORKSPACE / OVERVIEW</small><h1>Investigation dashboard</h1>
      <p>{busy?"Refreshing records…":time?"Updated "+time+" · Refreshes every minute":"Refresh to try again"}</p></div>
      <button className="ghost-button" disabled={busy} onClick={load}><RefreshCw size={16}/> Refresh</button></div>
    {error&&<p role="alert">Could not load records. Check your connection or sign in again.</p>}
    {data&&<>
      <div className="work-metrics">
        {[[FolderOpen,"Open cases",open,"/cases?status=open"],[Files,"Evidence",rows.length,"/evidence"],
          [Clock,"No screening result",waiting,"/evidence?mode=pending"],[ShieldAlert,"Invalid hash format",rows.filter(invalid).length,"/evidence?mode=invalid"]]
          .map(([Icon,label,n,to])=><Link key={label} to={to}><Icon size={21}/><ArrowUpRight size={16}/><span>{label}</span><strong>{n}</strong></Link>)}
      </div>
      <div className="rc-insights">
        <section>
          <h2>File extensions <small>Select a format to filter</small></h2>
          {groups.slice(0,expanded?groups.length:5).map(([label,n])=><Link to={"/evidence?ext="+encodeURIComponent(label)} className="rc-bar r5bar" key={label}>
            <span>{label}</span><div><i style={{width:(100*n/rows.length)+"%"}}/></div><b>{n}</b>
          </Link>)}
          {groups.length>5&&<button className="ghost-button" onClick={()=>expand(!expanded)}>{expanded?"Top five":"All "+groups.length+" formats"}</button>}
          {!groups.length&&<p>No files in your workspace.</p>}
        </section>
        <section aria-label="Review notifications">
          <h2>Review queue <Link to="/evidence?mode=attention">{alerts} unique records ↗</Link></h2>
          <p role="status">{alerts?both+" records appear in both groups. Check file integrity before screening.":"No missing results or malformed hashes."}</p>
          <Link className="rc-queue" to="/evidence?mode=invalid">Invalid SHA-256 format <b>{rows.filter(invalid).length} ↗</b></Link>
          <Link className="rc-queue" to="/evidence?mode=pending">No screening result <b>{waiting} ↗</b></Link>
          <p>Format checks alone cannot detect altered files.</p>
        </section>
      </div>
      <div className="work-split">
        <section><h2>Cases <Link to="/cases">View all ({cases.length})</Link></h2>
          <div className="work-filters">{["open","closed","archived"].map(s=><Link key={s} to={"/cases?status="+s}>{s} · {cases.filter(c=>c.status===s).length}</Link>)}</div>
          {cases.slice(0,6).map(c=><Link className="work-row" key={c.case_id} to={"/cases/"+c.case_id}>
            <div><small>{c.case_number}</small><strong>{c.title}</strong></div><span>{count.has(c.case_id)?(screened.get(c.case_id)||0)+" / "+count.get(c.case_id)+" screened":"No files"}</span><b data-state={c.status}>{c.status||"Unknown"}</b></Link>)}
          {!cases.length&&<p>No cases available to you.</p>}
        </section>
        <section><h2>Latest evidence <Link to="/evidence">Registry ↗</Link></h2>
          <p>{rows.length-waiting} of {rows.length} records have screening results</p>
          <progress value={rows.length-waiting} max={rows.length||1} aria-label="Screened evidence"/>
          {rows.slice(0,6).map(e=><Link className="work-row" key={e.evidence_id} to={"/evidence?id="+encodeURIComponent(e.evidence_id)}>
            <div><small>Case {e.case_id} / {e.evidence_id}</small><strong><EvidenceName name={e.file_name}/></strong></div>
            <span>{invalid(e)?"Invalid hash":pending(e)?"Pending":"Screened"}</span></Link>)}
          {!rows.length&&<p>No evidence available to you.</p>}
        </section>
      </div>
    </>}
  </div>
}
