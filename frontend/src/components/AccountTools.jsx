import {Seek13} from "./Inspect13";
import DocumentLab from "./DocumentLab";
import VideoLab from "./VideoLab";
import ImageLab from "./ImageLab";
import EmailChange from "./EmailChange";
import Wave from "./Wave";
import {useRef,useState,useEffect} from "react";
import {KeyRound,Eye} from "lucide-react";
import api from "../api/axiosClient";
import {useAuth} from "../auth/AuthContext";

export function PasswordButton(){
  const dialog=useRef(null);
  const {user,logoutUser}=useAuth();
  const [busy,setBusy]=useState(false),[note,setNote]=useState("");
  async function submit(event){
    event.preventDefault();
    const form=event.currentTarget;
    const {current,next,repeat}=Object.fromEntries(new FormData(form));
    if(next!==repeat){setNote("New passwords must match.");return}
    if(busy||!window.confirm("Save this password and sign out all sessions?"))return;
    setBusy(true);
    try{
      await api.post("/auth/password",{current,next});
      form.reset();dialog.current.close();logoutUser();window.location.replace("/login");
    }catch(e){setNote(e.response?.data?.error||"Could not confirm the change. Check your connection.")}
    finally{setBusy(false)}
  }
  return <>{user&&user.role!=="admin"&&<EmailChange/>}<button className="key-btn" onClick={()=>{setNote("");dialog.current.showModal()}}><KeyRound size={16}/> Change password</button>
    <dialog ref={dialog} className="rc-dialog" aria-label="Change password" onCancel={e=>{if(busy)e.preventDefault()}} onClose={e=>e.target.querySelector("form").reset()}>
      <form onSubmit={submit}>
        <h2>Change password</h2><p>Use at least 12 characters. Saving signs you out on all devices.</p>
        <label>Current password<input required name="current" type="password" autoComplete="current-password"/></label>
        <label>New password<input required name="next" type="password" minLength={12} autoComplete="new-password"/></label>
        <label>Confirm new password<input required name="repeat" type="password" minLength={12} autoComplete="new-password"/></label>
        <p role="alert">{note}</p>
        <button type="button" className="ghost-button" disabled={busy} onClick={()=>dialog.current.close()}>Cancel</button>
        <button className="primary-button" disabled={busy}>{busy?"Saving…":"Save and sign out"}</button>
      </form>
    </dialog></>;
}

function Clip({file,latest}){
  const player=useRef(null);
  const [magnification,magnify]=useState(1);
  useEffect(()=>{
    const element=player.current;
    const bytes=Uint8Array.from(atob(file.content),c=>c.charCodeAt(0));
    const url=URL.createObjectURL(new Blob([bytes],{type:file.mime}));
    element.src=url;
    return ()=>{
      element.pause();
      element.removeAttribute("src");
      element.load();
      URL.revokeObjectURL(url);
    };
  },[file]);
  const Tag=file.mime==="video/mp4"?"video":"audio";
  return <>{Tag==="audio"&&<Wave file={file} player={player}/>}
    <div style={Tag==="video"?{overflow:"auto",maxHeight:"60vh"}:undefined}><Tag ref={player} controls playsInline controlsList="nodownload noremoteplayback"
    disablePictureInPicture draggable={false} onContextMenu={e=>e.preventDefault()}
    style={{display:"block",width:magnification*100+"%",maxWidth:"none",maxHeight:magnification===1?"60vh":"none"}}/></div>
    <Seek13 latest={latest} player={player} file={file}/>
    {Tag==="video"&&<VideoLab player={player} index={file.videoIndex} zoom={magnification} magnify={magnify}/>}
    <label>Playback speed <select defaultValue="1" onChange={e=>player.current.playbackRate=Number(e.target.value)}>
      {[0.5,1,1.5,2].map(rate=><option key={rate} value={rate}>{rate}×</option>)}
    </select></label></>;
}

export function Preview({id,latest}){
  const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const {user}=useAuth();
  const canvas=useRef(null),request=useRef(null),panel=useRef(null),source=useRef(null);
  const [seconds,time]=useState(60),[zoom,scaleBy]=useState(1),[angle,rotate]=useState(0);
  const pageInput=useRef(null);
  const [logs,history]=useState(null);
  async function loadHistory(){
    try{
      const result=await api.get("/evidence/"+encodeURIComponent(id)+"/preview-history");
      history(result.data);
    }catch{history(false)}
  }
  function reset(){scaleBy(1);rotate(0)}
  useEffect(()=>{
    if(!data?.pages||!source.current)return;
    const c=canvas.current,original=source.current;
    const swap=angle%180!==0;
    c.width=swap?original.height:original.width;
    c.height=swap?original.width:original.height;
    const ctx=c.getContext("2d");
    ctx.translate(c.width/2,c.height/2);
    ctx.rotate(angle*Math.PI/180);
    ctx.drawImage(original,-original.width/2,-original.height/2);
  },[data,angle]);
  function clear(){
    request.current?.abort();
    request.current=null;
    if(panel.current&&document.fullscreenElement===panel.current)document.exitFullscreen().catch(()=>{});
    source.current=null;
    reset();time(60);history(null);
    if(canvas.current)canvas.current.width=0;
    setData(null);setBusy(false);setError("");
  }
  useEffect(()=>{
    const hide=()=>{if(document.hidden)clear()};
    const changed=e=>{if(!e.key||e.key==="user"||e.key==="token")clear()};
    window.addEventListener("storage",changed);
    window.addEventListener("pagehide",clear);
    window.addEventListener("blur",clear);
    document.addEventListener("visibilitychange",hide);
    return ()=>{
      request.current?.abort();
      window.removeEventListener("storage",changed);
      window.removeEventListener("pagehide",clear);
      window.removeEventListener("blur",clear);
      document.removeEventListener("visibilitychange",hide);
    };
  },[]);
  useEffect(()=>{
    if(!data)return;
    const end=Date.now()+60000;
    const timer=setTimeout(clear,60000);
    const tick=setInterval(()=>time(Math.max(0,Math.ceil((end-Date.now())/1000))),500);
    return ()=>{clearTimeout(timer);clearInterval(tick)};
  },[data]);
  async function show(page=1){
    if(request.current)return;
    const token=localStorage.getItem("token");
    if(!token){setError("Sign in to preview evidence.");return}
    const controller=new AbortController();
    request.current=controller;
    const valid=()=>!controller.signal.aborted&&!document.hidden&&localStorage.getItem("token")===token;
    setBusy(true);setError("");
    try{
      const {data:file}=await api.get("/evidence/"+encodeURIComponent(id)+"/preview",{params:{page},signal:controller.signal});
      if(!valid())return;
      reset();time(60);history(null);
      if(file.previewVersion!==3){setError("Restart the updated preview server.");return}
      if(["audio/mpeg","video/mp4"].includes(file.mime)){setData({...file,clip:true});return}
      if(file.mime==="text/plain"){setData(file);return}
      if(!["image/png","image/jpeg"].includes(file.mime))throw Error();
      // Decode in memory. Never create a draggable image URL.
      const bytes=Uint8Array.from(atob(file.content),char=>char.charCodeAt(0));
      const bitmap=await createImageBitmap(new Blob([bytes],{type:file.mime}));
      try{
        if(!valid()||!canvas.current)return;
        const target=document.createElement("canvas");
        const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height));
        target.width=Math.max(1,Math.round(bitmap.width*scale));
        target.height=Math.max(1,Math.round(bitmap.height*scale));
        target.getContext("2d").drawImage(bitmap,0,0,target.width,target.height);
        source.current=target;
        setData({image:true,info:file.imageInfo,ela:file.ela,label:file.label,note:file.note,page:file.page,pages:file.pages});
      }finally{bitmap.close()}
    }catch(e){if(valid())setError(e.response?.data?.error||"Preview unavailable. Refresh and check access.")}
    finally{if(request.current===controller){request.current=null;setBusy(false)}}
  }
  return <section ref={panel} className="rc-preview viewer4" onDragStartCapture={e=>e.preventDefault()}>
    <div className="v4bar">
      <button onClick={()=>busy||data?clear():show()}><Eye size={16}/>{busy?"Cancel preview":data?"Hide preview":"Preview file"}</button>
      {data&&<>
        {document.fullscreenEnabled&&<button onClick={()=>(
          document.fullscreenElement?document.exitFullscreen():panel.current.requestFullscreen()
        ).catch(()=>setError("Full screen unavailable"))}>Toggle full screen</button>}
        <strong style={{marginLeft:"auto",color:seconds<=10?"#ffc576":"#60eabf"}}>Hides in {seconds}s</strong>
      </>}
    </div>
    <small>Up to 32 MiB · Preview access is logged · Switching windows hides the preview</small>
    {error&&<p role="alert">{error}</p>}
    {data&&<>
      <small>SHA-256 matched · {data.label}</small>
      <small>{data.pages?"Watermarked PDF":data.note||"Text preview"}{data.truncated?" · First 8,000 characters":""}</small>
      {data.image&&<div className="v4bar">
        {data.pages&&<>
          <button type="button" disabled={busy||data.page===1} onClick={()=>show(1)}>First</button>
          <button type="button" disabled={busy||data.page<=1} onClick={()=>show(data.page-1)}>Previous</button>
          <label>Page <input ref={pageInput} key={data.page} type="number" min="1" max={data.pages} required defaultValue={data.page}
            aria-label="PDF page number" style={{width:84}} disabled={busy}
            onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();if(e.currentTarget.reportValidity())show(e.currentTarget.valueAsNumber)}}}/> of {data.pages}</label>
          <button type="button" disabled={busy} onClick={()=>{
            const input=pageInput.current;
            if(input.reportValidity())show(input.valueAsNumber);
          }}>Go</button>
          <button type="button" disabled={busy||data.page>=data.pages} onClick={()=>show(data.page+1)}>Next</button>
          <button type="button" disabled={busy||data.page===data.pages} onClick={()=>show(data.pages)}>Last</button>
        </>}
        <button aria-label="Zoom out" disabled={zoom<=0.5} onClick={()=>scaleBy(zoom-0.25)}>−</button>
        {zoom*100}%
        <button aria-label="Zoom in" disabled={zoom>=4} onClick={()=>scaleBy(zoom+0.25)}>+</button>
        <button onClick={()=>rotate((angle+90)%360)}>Rotate 90°</button>
        <button onClick={reset}>Reset</button>
      </div>}
      {data.clip?<Clip file={data} latest={latest}/>:!data.image&&<DocumentLab file={data}/>}
    </>}
    {data?.image&&!data.pages&&<ImageLab latest={latest} source={source.current} info={data.info} ela={data.ela} zoom={zoom} angle={angle}/>}
    <div className="v4frame" hidden={!data?.pages}>
      <canvas ref={canvas} aria-label="Evidence preview" role="img" draggable={false}
        onContextMenu={e=>e.preventDefault()}
        style={{display:"block",width:zoom*100+"%",height:"auto",maxWidth:"none",userSelect:"none",WebkitUserDrag:"none"}}/>
    </div>
    {user?.role==="admin"&&<details onToggle={e=>{if(e.currentTarget.open)loadHistory()}} key={data?.label||"closed"}>
      <summary>Preview access · Latest 25 requests</summary>
      <small>Each PDF page request counts separately.</small>
      {logs===false?"History unavailable":!logs?"Loading…":!logs.length?"No recorded previews":logs.map((row,i)=>
        <small key={i}>{row.full_name||"User"} #{row.accessed_by} · {new Date(row.accessed_at).toLocaleString()}</small>)}
    </details>}
  </section>
}
