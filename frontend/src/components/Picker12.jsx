import {useEffect,useState} from "react";
import {ArrowUpRight,FileImage,FileAudio,FileVideo,FileText,FileSpreadsheet,File,Search} from "lucide-react";
import {getEvidence} from "../api/evidence";
import {extension} from "./registry.mjs";
import {choices,reviewState} from "./workspace12.mjs";
import EvidenceName from "./EvidenceName";

export function FileBadge({row}){
  const ext=extension(row);
  const [Icon,color]=["JPG","JPEG","PNG","WEBP","HEIC","HEIF"].includes(ext)?[FileImage,"violet"]:
    ["MOV","MP4"].includes(ext)?[FileVideo,"blue"]:
    ["FLAC","MP3","AAC","WAV","M4A","OGG","OPUS"].includes(ext)?[FileAudio,"gold"]:
    ["XLSX","CSV"].includes(ext)?[FileSpreadsheet,"green"]:
    ext==="Other"?[File,"blue"]:[FileText,"green"];
  return <span className={"file12 "+color}><Icon size={17}/>{ext}</span>;
}

export default function Picker12({choose,disabled,action}){
  const [rows,setRows]=useState(null),[error,fail]=useState(false),[query,search]=useState("");
  const [page,setPage]=useState(0),[reload,refresh]=useState(0);
  useEffect(()=>{
    let alive=true;
    fail(false);
    getEvidence().then(({data})=>{
      if(!Array.isArray(data))throw Error();
      if(alive)setRows(data);
    }).catch(()=>{if(alive)fail(true)});
    return ()=>{alive=false};
  },[reload]);
  const list=choices(rows||[],query),offset=page*5;
  return <section className="panel picker12">
    <header><div><h2>Choose evidence</h2><p>Select a record to fill the ID, then {action}.</p></div>
      <label><Search size={16}/><input aria-label="Find accessible evidence" type="search" value={query}
        placeholder="Filename, case ID or hash" onChange={e=>{search(e.target.value);setPage(0)}}/></label></header>
    {error?<p role="alert">Couldn’t load records. You can still enter an ID above. <button onClick={()=>refresh(reload+1)}>Retry</button></p>:
    !rows?<p role="status">Loading evidence…</p>:!list.length?<p role="status">No matching records.</p>:
    <>{list.slice(offset,offset+5).map(row=><button type="button" className="pickRow12" key={row.evidence_id}
      disabled={disabled} onClick={()=>choose(String(row.evidence_id))}>
      <FileBadge row={row}/><span><b><EvidenceName name={row.file_name}/></b><small>{row.evidence_id} · Case {row.case_id}</small></span>
      <span className="state12" data-state={reviewState(row)}>{reviewState(row)}</span><ArrowUpRight size={16}/>
    </button>)}
    <footer><span role="status">{offset+1}–{Math.min(offset+5,list.length)} of {list.length}</span>
      <button disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
      <button disabled={offset+5>=list.length} onClick={()=>setPage(page+1)}>Next</button></footer></>}
  </section>;
}
