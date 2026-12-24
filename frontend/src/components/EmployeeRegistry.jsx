import {useState} from "react";
import api from "../api/axiosClient";
import "./EmployeeRegistry.css";

const fields = [["employee_id","Employee ID",40],["email","Official email",150],
  ["full_name","Full name",150],["department","Department",100],["designation","Designation",100]];

export default function EmployeeRegistry(){
  const [rows,setRows]=useState([]);
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState("");
  async function refresh(action){
    if(busy)return;
    setBusy(true);
    setNote("");
    let saved=false;
    try{
      let message;
      if(action){message=(await action())?.data?.message;saved=true}
      const {data}=await api.get("/auth/registry");
      setRows(data);
      setNote(saved?(message||"Registry updated."):"");
    }catch(e){
      setNote(saved?"Saved. Refresh to see the latest entries.":e.response?.data?.error||"Could not load the registry. Please retry.");
    }finally{setBusy(false)}
  }
  function add(e){
    e.preventDefault();
    const form=e.currentTarget;
    const body=Object.fromEntries(new FormData(form));
    refresh(async()=>{await api.post("/auth/registry",body);form.reset()});
  }
  function decide(row,decision){
    const reason=decision==="reject"?window.prompt("Reason for rejecting "+row.employee_id+" (required, up to 300 characters)"):"";
    if(decision==="reject"&&!reason?.trim())return;
    if(!window.confirm((decision==="approve"?"Approve after independently checking identity":"Reject")+" · "+row.full_name+" ("+row.official_email+")? This decision is final."))return;
    refresh(()=>api.post("/auth/registry/decision",{employee_id:row.employee_id,decision,reason}));
  }
  function retire(row){
    if(window.confirm("Permanently retire "+row.employee_id+"? Its ID and email stay reserved. This does not disable existing accounts."))
      refresh(()=>api.post("/auth/registry/retire",{employee_id:row.employee_id,email:row.official_email}));
  }
  return <details className="rcRegistry" onToggle={e=>{if(e.currentTarget.open)refresh()}}>
    <summary>Employee registry</summary>
    <p>Enter details from official records. Email verification confirms mailbox access only. Check the person against official records before approval.</p>
    <form onSubmit={add}>
      {fields.map(([name,label,max])=><label key={name}>{label}
        <input type={name==="email"?"email":"text"} name={name} required maxLength={max} disabled={busy}/>
      </label>)}
      <button disabled={busy}>Add employee</button>
    </form>
    <p role="status">{busy?"Updating…":note}</p>
    <button disabled={busy} onClick={()=>refresh()}>Refresh registry</button>
    {!busy&&!note&&!rows.length&&<p>No employees registered yet.</p>}
    {rows.map(r=><article key={r.employee_id}>
      <div><strong>{r.full_name} · {r.employee_id}</strong><br/>{r.official_email}<br/>{r.department} · {r.designation}</div>
      <span>{r.retired_at?"Retired":r.linked?"Account exists":r.decision==="approve"?"Approved · awaiting password":r.decision==="reject"?"Rejected":r.verified_at?"Email verified · review required":r.requested_at?"Awaiting email verification":"Awaiting request"}</span>
      {r.verified_at&&!r.decision&&!r.retired_at&&!r.linked&&<>
        <button disabled={busy} onClick={()=>decide(r,"approve")}>Approve</button>
        <button disabled={busy} onClick={()=>decide(r,"reject")}>Reject</button>
      </>}
      {r.decided_at&&<details><summary>Decision history</summary>
        <p>{r.decision==="approve"?"Approved":"Rejected"} by admin #{r.actor} · {new Date(r.decided_at).toLocaleString()}</p>
        {r.reason&&<p>{r.reason}</p>}</details>}
      {!r.retired_at&&<button disabled={busy} onClick={()=>retire(r)}>Retire entry</button>}
    </article>)}
  </details>;
}
