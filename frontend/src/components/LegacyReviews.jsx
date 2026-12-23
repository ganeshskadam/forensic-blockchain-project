import {useState} from "react";
import api from "../api/axiosClient";

export default function LegacyReviews(){
  const [rows,setRows]=useState(null),[busy,setBusy]=useState(false);
  const [message,setMessage]=useState(""),[selected,select]=useState(null),[reason,edit]=useState("");
  async function update(item){
    if(busy)return;
    const action=item?.acknowledged?"reopen":"acknowledge";
    if(item && !window.confirm("Record "+action+" for "+item.id+"? This keeps the audit finding open."))return;
    setBusy(true);setMessage("");
    try{
      if(item){
        const {id,token,revision}=item;
        await api.post("/auth/legacy-reviews",{id,token,revision,action,reason});
      }
      const response=await api.get("/auth/legacy-reviews");
      setRows(response.data);select(null);edit("");
      if(item)setMessage("Review recorded. Evidence and audit status are unchanged.");
    }catch(e){
      setRows(null);select(null);edit("");
      setMessage(e.response?.status===409?"Record changed. Reload reviews before continuing.":"Unable to confirm review state. Reload before retrying.");
    }finally{setBusy(false)}
  }
  return <section aria-label="Legacy evidence reviews">
    <div className="r5controls"><h2>Legacy evidence reviews</h2>
      <button disabled={busy} onClick={()=>update(null)}>{busy?"Checking…":rows?"Reload reviews":"Load reviews"}</button>
    </div>
    <p>Live records with invalid registered SHA-256 values. Acknowledging documents a finding. Screening stays blocked and audit results remain unchanged.</p>
    <div role="status">{message}</div>
    {rows && <p>{rows.filter(r=>!r.acknowledged).length} awaiting review · {rows.filter(r=>r.acknowledged).length} acknowledged</p>}
    {rows?.map(r=><article key={r.id} style={{borderTop:"1px solid #38504c",paddingBlock:"1rem",overflowWrap:"anywhere"}}>
      <div className="r5controls">
        <strong>{r.id} · Case {r.caseId??"unassigned"}</strong>
        <span>{r.acknowledged?"Acknowledged":"Awaiting review"}</span>
        <button disabled={busy} onClick={()=>{select(selected===r.id?null:r.id);edit("")}}>
          {selected===r.id?"Cancel":r.acknowledged?"Reopen":"Acknowledge"}
        </button>
      </div>
      {selected===r.id && <form onSubmit={e=>{e.preventDefault();update(r)}}>
        <label>Reason for {r.id} (10–500 characters)
          <textarea style={{display:"block",width:"100%",background:"#091514",color:"inherit",padding:10}}
            rows={3} required maxLength={500} disabled={busy} value={reason} onChange={e=>edit(e.target.value)}/>
        </label>
        <button disabled={busy||[...reason.trim()].length<10}>Save review</button>
      </form>}
      {r.history.length>0 && <details><summary>Review history ({r.history.length})</summary>
        {r.history.map(h=><p key={h.revision}>{new Date(h.occurred_at).toLocaleString()} · Admin #{h.actor} · {h.action==="reopen"?"Reopened":"Acknowledged"}{!h.sameRecord?" · Earlier registration details":""}<br/>{h.reason}</p>)}
      </details>}
    </article>)}
  </section>
}
