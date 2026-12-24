import {useState,useEffect} from "react";
import {ShieldCheck,RefreshCw} from "lucide-react";
import api from "../api/axiosClient";
import "./SecurityOverview.css";

const when=value=>new Date(value).toLocaleString();
const name=u=>u.full_name+" · #"+u.user_id;
function Panel(){
  const [data,set]=useState(null),[error,fail]=useState(false);
  const [group,filter]=useState("attention"),[kind,category]=useState("all");
  const [search,find]=useState(""),[version,reload]=useState(0);
  useEffect(()=>{
    let active=true;
    const c=new AbortController();
    async function load(){
      if(document.hidden)return;
      try{
        const result=await api.get("/auth/security-overview",{signal:c.signal});
        if(active){set(result.data);fail(false)}
      }catch{if(active){fail(true);set(null)}}
    }
    load();
    const timer=setInterval(load,60000);
    document.addEventListener("visibilitychange",load);
    return ()=>{active=false;c.abort();clearInterval(timer);document.removeEventListener("visibilitychange",load)};
  },[version]);
  const refresh=<button onClick={()=>reload(v=>v+1)}><RefreshCw size={15}/> Refresh</button>;
  if(!data)return <div className="fcSecBar"><p role="status">{error?"Security overview unavailable. Check the server and retry.":"Loading security overview…"}</p>{refresh}</div>;
  const users=data.accounts,active=users.filter(u=>u.active);
  const enabled=active.filter(u=>u.enabled),missing=active.filter(u=>!u.enabled);
  const locked=active.filter(u=>u.locked_until),resets=active.filter(u=>u.recovery_until);
  const groups={attention:active.filter(u=>u.locked_until||u.recovery_until||!u.enabled),
    active,enabled,missing,locked,resets,inactive:users.filter(u=>!u.active)};
  const labels={attention:"Needs attention",active:"Active accounts",enabled:"2FA enabled",missing:"Without 2FA",locked:"2FA locked",resets:"Recovery pending",inactive:"Inactive"};
  const lookup=new Map(users.map(u=>[u.user_id,name(u)]));
  const display=id=>lookup.get(id)||"#"+id;
  const match=s=>s.toLowerCase().includes(search.trim().toLowerCase());
  const rows=groups[group].filter(u=>match(name(u)+" "+u.role));
  const events=data.events.filter(e=>(kind==="all"||kind===e.category)&&match([display(e.actor_id),display(e.target_id),e.action].join(" ")));
  return <>
    <div className="fcSecBar"><p>Checked {when(data.checked)} · Updates every minute while visible</p>{refresh}</div>
    <div className="fcSecTiles">{["active","enabled","missing","locked","resets"].map(k=>
      <button key={k} aria-pressed={group===k} onClick={()=>filter(k)}>
        <span>{labels[k]}</span><b>{groups[k].length}</b></button>)}</div>
    <div className="fcSecNotice">
      <strong>{missing.filter(u=>u.role==="admin").length} active admins without 2FA</strong>
      <span>{data.passwords} failed sign-ins · current and previous 23 hourly buckets</span>
      <span>{data.failed_factors} failed authenticator checks · past 24 hours</span>
    </div>
    <div className="fcSecBar"><h3>Account status</h3>
      <input type="search" aria-label="Search accounts and events" placeholder="Search name, ID or event" value={search} onChange={e=>find(e.target.value)}/>
      <select aria-label="Account group" value={group} onChange={e=>filter(e.target.value)}>{Object.keys(labels).map(k=>
        <option key={k} value={k}>{labels[k]} ({groups[k].length})</option>)}</select></div>
    <div className="fcSecList">{!rows.length&&<p>No matching accounts.</p>}
      {rows.map(u=><div key={u.user_id}><strong>{name(u)}</strong><span>{u.role.replaceAll("_"," ")}</span>
        <span>{!u.active?"Inactive":u.enabled?"2FA enabled":u.required?"Enrollment required":"2FA optional · off"}
          {u.locked_until&&<em>Locked until {when(u.locked_until)}</em>}
          {u.recovery_until&&<em>Recovery code expires {when(u.recovery_until)}</em>}</span></div>)}</div>
    <div className="fcSecBar"><h3>Latest security events</h3>
      <select aria-label="Event category" value={kind} onChange={e=>category(e.target.value)}>
        <option value="all">All events</option><option value="alert">Alerts</option>
        <option value="recovery">Recovery</option><option value="access">Access</option></select></div>
    <p>Latest 100 security events. Times use your browser’s time zone.</p>
    <div className="fcSecList">{!events.length&&<p>No matching events.</p>}
      {events.map(e=><div key={e.event_id}>
        <time>{when(e.occurred_at)}</time>
        <strong className={e.category==="alert"?"fcSecWarn":""}>{e.action}</strong>
        <span>{display(e.actor_id)}{e.target_id&&e.target_id!==e.actor_id?" → "+display(e.target_id):""}</span>
      </div>)}</div>
  </>;
}
export default function SecurityOverview(){
  const [open,toggle]=useState(false);
  return <details className="fcSec" onToggle={e=>toggle(e.currentTarget.open)}>
    <summary><ShieldCheck size={19}/> Security overview</summary>
    {open&&<Panel/>}
  </details>;
}
