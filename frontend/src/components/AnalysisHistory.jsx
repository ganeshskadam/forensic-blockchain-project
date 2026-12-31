import ReportSummary from "./ReportSummary";
import {screening} from "./screening.mjs";
import RuleReport from "./RuleReport";
import { useEffect, useState } from "react";
import api from "../api/axiosClient";

export default function AnalysisHistory({item,refresh,renderPreview,review=false,readOnly=false}) {
  const url = "/evidence/"+encodeURIComponent(item.evidence_id)+(review ? "/review-history" : "/analyses");
  const [rows,setRows] = useState(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api.get(url,{signal:controller.signal}).then(r=>setRows(r.data))
      .catch(()=>{if(!controller.signal.aborted) setMessage("History unavailable");});
    return ()=>controller.abort();
  },[url]);
  async function repeat(){
    if(busy || !window.confirm("Save a new screening result and keep previous reports?")) return;
    setBusy(true);
    setMessage("Checking file and blockchain…");
    try {
      await api.post(url);
      setMessage("Saved. Updating history…");
      setRows((await api.get(url)).data);
      await refresh();
      setMessage("Saved a new screening result.");
    } catch (error) { setMessage(error.response?.data?.error || "Unable to confirm the result. Reopen history before retrying."); }
    finally { setBusy(false); }
  }
  return <section style={{overflowWrap:"anywhere",padding:"1rem 0"}}>
    {renderPreview?.(rows?.[0])}
    <h3>Screening history</h3>
    <p>Rule-based checks. A low score cannot establish authenticity.</p>
    {!readOnly && <button type="button" className="ghost-button" disabled={busy || !rows} onClick={repeat}>
      {busy ? "Processing…" : rows?.length===0 ? "Run first screening" : "Run screening again"}</button>}
    <span role="status"> {message}</span>
    {!!rows?.length && <ReportSummary item={item} rows={rows}/>}
    {rows?.length===0 && <p>No saved results.</p>}
    {rows?.map(r=><details key={r.analysis_id} style={{marginTop:12}}>
      <summary>#{r.analysis_id} · {r.screening_mode==="admin_batch"?"Admin batch · ":""} {r.engine_version || "Legacy"} · {screening(r).label}{screening(r).review?" · Review required":""}</summary>
      <p>{r.recorded_at || r.legacy_time} · {r.analysis_trigger || "Trigger unknown"} · User {r.requested_by ?? "unknown"}</p>
      <p>Structural risk {r.risk ?? "unavailable"} {r.score} · Schema {r.analysis_schema_version ?? "legacy"}</p>
      <RuleReport rules={r.expert_rules} compact/>
      <code>{r.analyzed_sha256 || "No recorded analysis hash"}</code>
      {Array.isArray(r.reasons) && r.reasons.map((reason,i)=><p key={i}>{String(reason)}</p>)}
    </details>)}
  </section>;
}
