import {useMemo,useState} from "react";
import {csv,tree,indicators,ranges} from "./documents.mjs";
import "./DocumentLab.css";

function Branch({node,depth=0}){
  const [open,toggle]=useState(depth<1);
  if(!node.children)return <div><b>{node.key}</b> · <span>{node.token}</span></div>;
  return <div>
    <button type="button" aria-expanded={open} onClick={()=>toggle(!open)}>{open?"▾":"▸"} {node.key} {node.token} · {node.children.length}</button>
    {open&&<section>{node.children.map((item,i)=><Branch key={i} node={item} depth={depth+1}/>)}</section>}
  </div>;
}
function Highlight({text,term}){
  if(!term)return text;
  const pieces=[];
  let last=0;
  for(const pos of ranges(text,term)){
    pieces.push(text.slice(last,pos),<mark key={pos}>{text.slice(pos,pos+term.length)}</mark>);
    last=pos+term.length;
  }
  return <>{pieces}{text.slice(last)}</>;
}

export default function DocumentLab({file}){
  const {content,format,truncated}=file;
  const structured=useMemo(()=>{
    if(truncated)return null;
    try{
      if(format==="csv")return {table:csv(content)};
      if(format==="json")return {tree:tree(content)};
    }catch{return null}
    return null;
  },[format,content,truncated]);
  const [mode,tab]=useState(structured?"structured":"text");
  const [term,search]=useState(""),[page,setPage]=useState(0),[severity,filter]=useState("");
  const hits=useMemo(()=>indicators(content),[content]);
  const table=mode==="structured"&&structured?.table;
  const source=useMemo(()=>content.split(/\r\n|\n|\r/),[content]);
  const rows=(table||source).map((v,i)=>({v,i})).filter(({v})=>{
    if(severity&&!new RegExp("\\b"+severity+"\\b","i").test(v))return false;
    return !term||(table?v:[v]).some(t=>ranges(t,term).length>0);
  });
  const total=Math.max(1,Math.ceil(rows.length/50)),shown=rows.slice(page*50,page*50+50);
  const label=table?"rows":"lines";
  function change(next){tab(next);setPage(0);filter("");search("")}
  return <section className="fcDoc">
    <div className="fcDocRow">
      <b>{format?.toUpperCase()||"Document"} · {content.length.toLocaleString()} preview characters</b>
      <button type="button" aria-pressed={mode==="text"} onClick={()=>change("text")}>Text</button>
      {structured&&<button type="button" aria-pressed={mode==="structured"} onClick={()=>change("structured")}>{structured.table?"Table":"JSON tree"}</button>}
      <button type="button" aria-pressed={mode==="hits"} onClick={()=>change("hits")}>Indicators · {hits.length}</button>
    </div>
    {!structured&&["csv","json"].includes(format)&&<small>Structured view unavailable for an incomplete, invalid or oversized preview. Showing the text excerpt.</small>}
    {mode==="hits"?<>
      <small>Possible email addresses, web URLs and IPv4 addresses in the excerpt. Select a value to search locally.</small>
      <div className="fcDocBody">{!hits.length&&"No matching patterns."}
        {hits.map(({type,value,count})=><button className="fcHit" key={type+value} type="button" onClick={()=>{change("text");search(value)}}>
          <b>{type} · {count}</b> {value}
        </button>)}
      </div>
    </>:mode==="structured"&&structured?.tree?<>
      <small>Expand a branch to inspect its values. Switch to Text to search the preview.</small>
      <div className="fcDocBody fcTree"><Branch node={structured.tree}/></div>
    </>:<>
      <div className="fcDocRow">
        <input type="search" maxLength={256} aria-label="Search preview" placeholder="Search this excerpt" value={term} onChange={e=>{search(e.target.value);setPage(0)}}/>
        {format==="log"&&<select aria-label="Log level" value={severity} onChange={e=>{filter(e.target.value);setPage(0)}}>
          <option value="">All levels</option>
          {["ERROR","WARN(?:ING)?","INFO","DEBUG","FATAL","TRACE"].map(s=><option key={s} value={s}>{s.startsWith("WARN")?"Warning":s}</option>)}
        </select>}
        <button type="button" onClick={()=>change(mode)}>Clear</button>
        <span role="status">{rows.length} matching {label}</span>
      </div>
      <div className="fcDocBody" key={page+term+severity+mode}>
        {rows.length===0?"No matching content.":table?<table><tbody>{shown.map(({i,v})=>
          <tr key={i}><th scope="row">{i+1}</th>{v.map((cell,j)=><td key={j}><Highlight text={cell} term={term}/></td>)}</tr>
        )}</tbody></table>:shown.map(({i,v})=><div className="fcLine" key={i}>
          <span>{i+1}</span><code><Highlight text={v} term={term}/></code>
        </div>)}
      </div>
      {total>1&&<div className="fcDocRow">
        <button type="button" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
        {page+1} / {total}
        <button type="button" disabled={page>=total-1} onClick={()=>setPage(page+1)}>Next</button>
      </div>}
    </>}
  </section>;
}
