import {useEffect,useState} from "react";
import api from "../api/axiosClient";

function status(result){
  if(!result)return "Unavailable";
  if(result.hash && result.size)return "Hash and size match";
  return [!result.hash && "Hash mismatch",!result.size && "Size mismatch"].filter(Boolean).join(" · ");
}

export default function RecoveryHistory(){
  const [data,setData]=useState(null);
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    if(!version)return;
    const controller=new AbortController();
    api.get("/auth/recovery-history",{signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setData(data)})
      .catch(()=>{if(!controller.signal.aborted)setData(false)});
    return ()=>controller.abort();
  },[version]);
  const busy=version>0 && data===null;
  return <section aria-label="Recovery history">
    <div className="r5controls"><h2>Recovery history</h2>
      <button disabled={busy} onClick={()=>{setData(null);setVersion(v=>v+1)}}>
        {busy?"Checking files…":"Check recovery files"}
      </button>
    </div>
    <small>Compares preserved files with the local recovery log and current files with the registration and log. Blockchain receipts are checked separately.</small>
    {data===false && <p role="alert">Recovery history unavailable.</p>}
    {data && <div aria-live="polite">
      <p>Checked {new Date(data.checked).toLocaleString()} · {data.runs.length} recovery folder{data.runs.length===1?"":"s"}</p>
      {data.runs.map((run,i)=>run.unavailable?
        <p key={i} role="alert">Incomplete or unreadable recovery log. Review offline.</p>:
        <div key={i}>
          <h3>{new Date(run.time).toLocaleString()} · Admin #{run.admin}</h3>
          {run.files.map(f=><div key={f.id}>
            <strong>{f.id}</strong>
            {[["Quarantine",f.before,f.quarantine],["Current",f.registered,f.current]].map(([name,size,result])=>
              <div key={name} className="r6row"><span>{name} · expected {size} bytes</span>
                <strong data-status={result?.hash && result?.size?"PASS":"REVIEW_REQUIRED"}>{status(result)}</strong>
              </div>)}
          </div>)}
        </div>)}
    </div>}
  </section>
}
