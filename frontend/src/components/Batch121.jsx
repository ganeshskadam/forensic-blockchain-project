import {processQueue} from "./queue121.mjs";
import {useEffect,useRef,useState} from "react";
import api from "../api/axiosClient";
import "./batch121.css";

const reasons={invalid:"Invalid registered hash",conflict:"Check saved hash",protected:"Newer or unknown version",
  current:"Already current",saved:"Saved",pending:"Pending",failed:"Check history before retrying"};
export default function Batch121({refresh}){
  const [plan,setPlan]=useState(null),[phase,setPhase]=useState("idle"),[message,info]=useState("");
  const [active,show]=useState("");
  const stop=useRef(false),mounted=useRef(false),busy=useRef(false);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;stop.current=true}},[]);
  const rows=plan?.rows||[];
  const count=state=>rows.filter(x=>x.state===state).length;
  const saved=count("saved"),current=count("current"),pending=count("pending"),failed=count("failed");
  const skipped=rows.length-saved-current-pending-failed;
  const exceptions=rows.filter(x=>!["pending","saved","current"].includes(x.state));
  function exportRun(){
    const report={exported:new Date().toISOString(),target:plan.target,
      scope:"Queue snapshot only. Historical receipts and custody findings require separate review.",
      counts:{saved,current,pending,failed,skipped},rows};
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
    const link=document.createElement("a");
    link.href=url;link.download="screening-"+Date.now()+".json";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  async function preview(){
    if(busy.current)return;
    busy.current=true;
    setPhase("loading");info("");setPlan(null);
    try{
      const {data}=await api.get("/evidence/batch/plan");
      if(!Array.isArray(data.rows)||data.target!=="2.11.0")throw Error();
      setPlan(data);
    }catch{info("Could not load the queue. Check your session and backend version.")}
    finally{busy.current=false;setPhase("idle")}
  }
  async function start(){
    if(busy.current||!pending||!window.confirm("Screen "+pending+" records across ALL cases, ignoring registry filters? Each successful check adds a report. Previous reports are kept."))return;
    stop.current=false;busy.current=true;setPhase("running");info("");
    const session=localStorage.getItem("token");
    try{
      await processQueue(rows,()=>stop.current||!mounted.current,async item=>{
        if(!session||localStorage.getItem("token")!==session){info("Session changed. Reload the queue.");stop.current=true;return}
        show(item.id);
        let state="failed",note="",analysis=null;
        try{
          const {data}=await api.post("/evidence/batch/run",{id:item.id,target:plan.target},{timeout:320000});
          if(data.id!==item.id||!Object.hasOwn(reasons,data.state)||["pending","failed"].includes(data.state))throw Error();
          state=data.state;analysis=data.analysis??null;
        }catch(error){
          const status=error.response?.status;
          note=status===422?"Check file or report support":status===409?"Check integrity, history or concurrent screening":"Result unconfirmed. Check history";
          if(![409,422].includes(status)){
            info("Queue interrupted. Check history and reload the queue before continuing.");
            stop.current=true;
          }
        }
        if(!mounted.current)return;
        setPlan(old=>({...old,rows:old.rows.map(x=>x.id===item.id?{...x,state,note,analysis}:x)}));
      });
    }finally{
      busy.current=false;
      if(mounted.current){show("");setPhase("finished");refresh()}
    }
  }
  const running=phase==="running"||phase==="stopping";
  return <section className="batch121">
    <header><div><h3>Update screenings</h3>
      <small>Admin · All cases, regardless of filters · One file at a time</small></div>
      <button disabled={running||phase==="loading"} onClick={preview}>{phase==="loading"?"Loading…":plan?"Reload queue":"Preview queue"}</button>
    </header>
    {plan&&<>
      <p>Engine {plan.target} · {current+saved} of {rows.length} current by saved hash and version. Each pending file is verified before saving.</p>
      <div className="numbers121">{[["Saved this run",saved],["Pending",pending],["Already current",current],["Skipped",skipped],["Failed or uncertain",failed]].map(([label,n])=><div key={label}><b>{n}</b>{label}</div>)}</div>
      <progress aria-label="Queue processed including skips" max={rows.length||1} value={rows.length-pending}/>
      <p role="status">{active?"Processing "+active:phase==="finished"?(pending?"Paused":"Queue finished"):"Queue preview"}</p>
      {running?<button disabled={phase==="stopping"} onClick={()=>{stop.current=true;setPhase("stopping")}}>{phase==="stopping"?"Finishing current file…":"Pause after current file"}</button>:
        <button className="primary-button" disabled={!pending||!!message} onClick={start}>{phase==="finished"?"Resume":"Start screening"} · {pending}</button>}
      {!running&&<button onClick={exportRun}>Export queue JSON · includes evidence IDs</button>}
      <p>Keep this page open. After leaving, preview again to continue from saved reports. Check failures before retrying. Historical audit findings stay open.</p>
      {!!exceptions.length&&<details><summary>Review exceptions ({exceptions.length})</summary>
        {exceptions.map(x=><p key={x.id}><bdi>{x.id}</bdi> · {x.note||reasons[x.state]}</p>)}</details>}
    </>}
    {message&&<p role="alert">{message}</p>}
  </section>
}
