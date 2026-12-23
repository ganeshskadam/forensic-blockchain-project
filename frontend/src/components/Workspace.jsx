import {useState,useEffect} from 'react';
import api from '../api/axiosClient';

export function StatusControl({record,onChange}){
  const [busy,setBusy]=useState(false),[note,setNote]=useState("");
  async function update(status){
    if(!confirm("Mark "+record.case_number+" as "+status+"? This changes its status only. Case access stays unchanged."))return;
    setBusy(true);
    try{
      await api.patch("/cases/"+record.case_id+"/status",{status,previous:record.status});
      onChange({...record,status});setNote("Status saved");
    }catch(e){setNote(e.response?.data?.error||"Unable to update status")}
    finally{setBusy(false)}
  }
  return <div className="work-tools">Case status
    <select aria-label="Case status" disabled={busy} value={record.status} onChange={e=>update(e.target.value)}>
      {["open","closed","archived"].map(s=><option key={s}>{s}</option>)}
    </select><span role="status">{note}</span></div>
}

export function AccessHistory(){
  const [rows,setRows]=useState([]),[note,setNote]=useState("");
  async function load(){
    setNote("Loading history…");
    try{const {data}=await api.get("/auth/access-events");setRows(data);setNote(data.length?"":"No changes recorded yet.")}
    catch{setRows([]);setNote("History unavailable.")}
  }
  return <details className="work-history" onToggle={e=>{if(e.currentTarget.open)load()}}>
    <summary>Recent access and case changes · last 50</summary>
    <p role="status">{note}</p>
    {rows.map(r=><div className="work-row" key={r.event_id}>
      <div><small>{new Date(r.occurred_at).toLocaleString()} · {r.actor}</small>
        <strong>{[r.action,r.target,r.case_number,r.previous&&r.previous+" → "+r.status].filter(Boolean).join(" · ")}</strong></div>
      {r.revoked!=null&&<span>{r.revoked} assignments removed</span>}
    </div>)}
  </details>
}

export function Membership({caseId,users}){
  const [rows,setRows]=useState([]),[user,setUser]=useState(""),[busy,setBusy]=useState(true);
  const [message,setMessage]=useState(""),[ready,setReady]=useState(false);
  const path="/case-assignments/"+caseId;
  async function load(){
    setBusy(true);
    try{
      const {data}=await api.get(path);
      setRows(data.assignments);setReady(true);
    }catch{setRows([]);setReady(false);setMessage("Could not load assignments. Refresh before continuing.")}
    finally{setBusy(false)}
  }
  useEffect(()=>{load()},[caseId]);
  async function change(item){
    if(busy||!ready)return;
    if(item&&!confirm("Remove "+item.email+" from case "+caseId+"? Access through this assignment will end."))return;
    setBusy(true);
    try{
      if(item)await api.delete(path+"/"+item.assignment_id);
      else await api.post(path,{user_id:Number(user)});
      setUser("");setMessage(item?"Access removed.":"Case member added.");
    }catch(e){setMessage(e.response?.data?.error||"Could not confirm change. Check the list.")}
    await load();
  }
  const available=users.filter(u=>!u.disabled_at&&!rows.some(r=>r.user_id===u.user_id));
  return <>
    <form className="work-tools" onSubmit={e=>{e.preventDefault();change(null)}}>
      <select required aria-label="Case member" disabled={!ready||busy} value={user} onChange={e=>setUser(e.target.value)}>
        <option value="">Select a member</option>
        {available.map(u=><option key={u.user_id} value={u.user_id}>{u.full_name} · {u.email} · {u.role}</option>)}
      </select>
      <button className="primary-button" disabled={!user||busy||!ready}>Assign case</button>
    </form>
    <p role="status">{busy?"Updating…":message}</p>
    {ready&&<h3>Current members ({rows.length})</h3>}
    {rows.map(r=><div className="work-row" key={r.assignment_id}>
      <div><strong>{r.full_name}</strong><small>{r.email} · {r.role.replaceAll("_"," ")}</small></div>
      <button className="work-danger" disabled={busy} onClick={()=>change(r)}>Remove access</button>
    </div>)}
  </>;
}
