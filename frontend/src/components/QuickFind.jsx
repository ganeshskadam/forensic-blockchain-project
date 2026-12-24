import {useEffect,useRef,useState} from "react";
import {Search,X,FileText,Folder} from "lucide-react";
import {Link} from "react-router-dom";
import {getCases} from "../api/cases";
import {getEvidence} from "../api/evidence";
import {quickMatches} from "./quickMatches.mjs";

function Results({close}){
  const [query,edit]=useState(""),[data,set]=useState(null);
  useEffect(()=>{
    let alive=true;
    Promise.all([getCases(),getEvidence()]).then(([c,e])=>{
      if(!Array.isArray(c.data)||!Array.isArray(e.data))throw Error();
      if(alive)set({cases:c.data,rows:e.data});
    }).catch(()=>{if(alive)set(false)});
    return ()=>{alive=false};
  },[]);
  const {cases,rows}=quickMatches(data,query);
  return <>
    <div className="search10"><Search size={21}/><input autoFocus type="search" aria-label="Search cases and evidence"
      placeholder="Case, filename, evidence ID or hash" value={query} onChange={e=>edit(e.target.value)}
      onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing)e.currentTarget.closest("dialog").querySelector("a")?.click()}}/>
      <button className="close10" aria-label="Close search" onClick={close}><X size={19}/></button></div>
    <div className="hits10">
      {!data?<p role="status">{data===false?"Search unavailable. Close and retry.":"Loading your records…"}</p>:<>
        {!cases.length&&!rows.length&&<p role="status">No matching records.</p>}
        {cases.length>0&&<h3>Cases · {cases.length}</h3>}
        {cases.slice(0,4).map(c=><Link onClick={close} key={c.case_id} to={"/cases/"+c.case_id}><Folder size={17}/><span>{c.title} <small>{c.case_number}</small></span></Link>)}
        {rows.length>0&&<h3>Evidence · {rows.length}</h3>}
        {rows.slice(0,6).map(r=><Link onClick={close} key={r.evidence_id} to={"/evidence?id="+encodeURIComponent(r.evidence_id)}><FileText size={17}/><span>{r.file_name} <small>{r.evidence_id}</small></span></Link>)}
        {(rows.length>6||cases.length>4)&&<p>Showing top matches. Type more to narrow the list.</p>}
      </>}
    </div>
  </>;
}
export default function QuickFind(){
  const dialog=useRef(null);
  const [active,set]=useState(false);
  function open(){
    if(document.querySelector("dialog[open], [aria-modal=true], .verification-modal, .modal-overlay, .modal-backdrop, .verification-modal-overlay"))return;
    dialog.current.showModal();set(true);
  }
  useEffect(()=>{
    const key=e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();open()}};
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  },[]);
  return <>
    <button className="find10" onClick={open}><Search size={17}/>Search cases &amp; evidence<kbd>Ctrl K</kbd></button>
    <dialog ref={dialog} aria-label="Find records" className="finder10" onClose={()=>set(false)} onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
      {active&&<Results close={()=>dialog.current.close()}/>}
    </dialog>
  </>;
}
