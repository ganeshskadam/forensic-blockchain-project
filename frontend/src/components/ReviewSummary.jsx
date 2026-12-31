import RecoveryExport from "./RecoveryExport";
import LegacyReviews from "./LegacyReviews";
import {overview} from "./auditOverview.mjs";
import RecoveryHistory from "./RecoveryHistory";
import {useEffect,useState} from "react";
import api from "../api/axiosClient";

export function Priority({record,onChange,admin}){
  const [busy,setBusy]=useState(false),[error,show]=useState("");
  const previous=record.review_priority||"normal";
  async function update(priority){
    setBusy(true);show("");
    try{
      await api.patch("/cases/"+record.case_id+"/priority",{priority,previous});
      onChange(old=>old.case_id===record.case_id?{...old,review_priority:priority}:old);
    }catch{show("Priority unavailable. Refresh the case before retrying.")}
    finally{setBusy(false)}
  }
  return <div className="r5controls">Review priority
    {admin?<select aria-label="Review priority" disabled={busy} value={previous} onChange={e=>update(e.target.value)}>
      <option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
    </select>:<strong>{previous}</strong>}
    {error&&<span role="alert">{error}</span>}
  </div>
}

function Findings({module:m}){
  const d=m.details;
  const title=<><span>{m.name}</span><strong data-status={m.status}>{m.status.replaceAll("_"," ")}</strong></>;
  if(!d)return <div className="r6row">{title}</div>;
  return <details className="r8module">
    <summary>{title}</summary>
    <small>Module exit code {m.exit_code??"unavailable"} · Counts from the saved audit</small>
    {d.replay&&<p className="r8replay">The audit confirmed local replay events. Historical findings remain open.</p>}
    {!d.metrics.length&&<p>Summary counts unavailable. Check this module in the saved report.</p>}
    {[[d.metrics,"Checks and totals"],[d.classifications,"Classifications"]].map(([rows,title])=>
      rows.length>0&&<div className="audit13" data-local={title==="Files and current local chain"} key={title}><h3>{title}</h3>{title==="Original registration history"&&<small>Historical receipts require independent verification against the original chain.</small>}
        <dl className="r8counts">{rows.map(({key,value})=><div key={key}>
          <dt>{key.toLowerCase().replaceAll("_"," ")}</dt><dd>{value}</dd>
        </div>)}</dl>
      </div>)}
    {m.status!=="PASS"&&<p>{d.guide}</p>}
    {m.name==="Historical Evidence Integrity" && m.status==="REVIEW_REQUIRED" && <details>
      <summary>Offline recovery guidance</summary>
      <p>Keep files with failed integrity checks for review. Invalid legacy hashes cannot verify a replacement.</p>
      <p>If files still differ, preserve the current copies. Rehearse recovery offline and run a fresh audit on the separate copy.</p>
    </details>}
  </details>
}

export default function ReviewSummary(){
  const [data,setData]=useState(null),[version,load]=useState(0),[only,filter]=useState(true);
  useEffect(()=>{
    const ctrl=new AbortController();
    setData(null);
    api.get("/auth/review-summary",{signal:ctrl.signal})
      .then(r=>{if(!ctrl.signal.aborted)setData(r.data)})
      .catch(()=>{if(!ctrl.signal.aborted)setData(false)});
    return ()=>ctrl.abort();
  },[version]);
  const report=data?.report,hours=data?.hours;
  const modules=report?.modules||[],visible=modules.filter(m=>!only||m.status!=="PASS");
  return <section className="r5activity r6">
    <RecoveryExport/>
    <RecoveryHistory/>
    <LegacyReviews/>
    <div className="r5controls"><h2>Latest saved forensic audit</h2>
      <button disabled={data===null} onClick={()=>load(version+1)}>Reload snapshot</button></div>
    {data===null?<p>Reading report…</p>:data===false?<p role="alert">Audit summary unavailable.</p>:<>
      {report===false?<p role="alert">Unable to validate the latest report and its checksums. Review the report folder.</p>:
        !report?<p>No saved audit. Run the master audit to generate a snapshot.</p>:<>
          <p><strong data-status={report.status}>{report.status.replaceAll("_"," ")}</strong> · {new Date(report.time).toLocaleString()} · Both report files match SHA256SUMS</p>
          <small>{report.id}</small>
          <details className="r8module" open>
            <summary>Current checks and historical findings</summary>
            <p>Saved counts only. A local receipt does not establish the original transaction history. Each journal record can have several failed checks.</p>
            {overview(modules).map(({title,items})=><div className="audit13" data-local={title==="Files and current local chain"} key={title}>
              <h3>{title}</h3>{title==="Original registration history"&&<small>Historical receipts require independent verification against the original chain.</small>}
              <dl className="r8counts">{items.map(({label,value})=><div key={label}>
                <dt>{label}</dt><dd>{value}</dd>
              </div>)}</dl>
            </div>)}
            {!overview(modules).length && <p>Summary counts unavailable.</p>}
          </details>
          <div className="r5controls"><button aria-pressed={only} onClick={()=>filter(true)}>Needs attention ({modules.filter(m=>m.status!=="PASS").length})</button>
          <button aria-pressed={!only} onClick={()=>filter(false)}>All modules ({modules.length})</button></div>
          <small>Expand a module to inspect its saved counts. Checks and records use different totals.</small>
          {visible.map(m=><Findings key={report.id+m.name} module={m}/>)}
          {!visible.length&&<p>No matching modules.</p>}
          <details><summary>Preservation checks · {report.checks.filter(c=>c.pass).length} / {report.checks.length} passed</summary>
            {report.checks.map(c=><div className="r6row" key={c.name}>{c.name.replaceAll("_"," ")}<strong>{c.pass?"Pass":"Check failed"}</strong></div>)}
          </details>
          <p>These checks describe the saved run. Reloading reads the files without running a new audit.</p>
        </>}
      <details><summary>Failed sign-ins · {hours?hours.reduce((n,h)=>n+Number(h.failures),0):"Unavailable"} · Current and previous 23 hourly buckets</summary>
        <p>Counting starts with RC6. Only hours with failures appear. No account names or passwords are recorded here.</p>
        {hours?.map(h=><div className="r6row" key={h.bucket}>{new Date(h.bucket).toLocaleString()}<strong>{h.failures}</strong></div>)}
      </details>
    </>}
  </section>
}
