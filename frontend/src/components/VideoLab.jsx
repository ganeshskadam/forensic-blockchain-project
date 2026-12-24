import {useEffect,useRef,useState} from "react";
import {changes,regions,clamp} from "./videoMarkers.mjs";
import "./VideoLab.css";

function Thumb({content}){
  const ref=useRef(null);
  useEffect(()=>{
    const c=ref.current;
    let active=true;
    const blob=new Blob([Uint8Array.from(atob(content),v=>v.charCodeAt(0))],{type:"image/jpeg"});
    createImageBitmap(blob).then(img=>{
      try{if(active)c.getContext("2d").drawImage(img,0,0)}finally{img.close()}
    }).catch(()=>{});
    return ()=>{active=false;c.getContext("2d")?.clearRect(0,0,160,90)};
  },[content]);
  return <canvas ref={ref} width="160" height="90" draggable={false} onContextMenu={e=>e.preventDefault()} aria-hidden="true"/>;
}

export default function VideoLab({index,player,zoom,magnify}){
  const [frame,set]=useState(0),[ready,enable]=useState(false),[playing,play]=useState(false);
  const pending=useRef(null);
  const fps=index?.fps||20,count=index?.scores.length||1;
  useEffect(()=>{
    const video=player.current;
    let timer;
    function sync(){
      cancelAnimationFrame(timer);
      enable(video.readyState>=1);
      play(!video.paused);
      if(!video.seeking){
        pending.current=null;
        set(clamp(Math.floor(video.currentTime*fps+.00001),count));
      }
      if(!video.paused&&!video.ended)timer=requestAnimationFrame(sync);
    }
    const events=["loadedmetadata","playing","pause","seeked","ended"];
    events.forEach(e=>video.addEventListener(e,sync));
    sync();
    return ()=>{cancelAnimationFrame(timer);events.forEach(e=>video.removeEventListener(e,sync))};
  },[player,fps,count]);
  if(!index)return <small>Frame analysis unavailable. Use the video controls for playback.</small>;
  const {scores,thumbs,dark}=index,peaks=changes(scores),ranges=regions(dark);
  function seek(n){
    if(!ready)return;
    const video=player.current;
    video.pause();
    const target=clamp(n,count);
    pending.current=target;
    video.currentTime=(target+.5)/fps;
    set(target);
  }
  const seconds=n=>(n/fps).toFixed(2)+" s";
  return <section className="fcVideo" aria-label="Video preview analysis">
    <div className="fcVRow">
      <b>Preview frame {frame+1} / {count}</b><strong>{seconds(frame)}</strong>
      <span>640 × 360 · {fps} fps · H.264</span>
      <select aria-label="Video magnification" value={zoom} onChange={e=>magnify(Number(e.target.value))}>
        {[1,2,3,4].map(z=><option key={z} value={z}>{z}× zoom</option>)}
      </select>
    </div>
    <div className="fcVRow">
      <button type="button" disabled={!ready||frame===0} onClick={()=>seek((pending.current??frame)-1)}>← Previous frame</button>
      <button type="button" disabled={!ready} onClick={()=>{const v=player.current;if(v.paused)v.play().catch(()=>{});else v.pause()}}>{playing?"Pause":"Play"}</button>
      <button type="button" disabled={!ready||frame===count-1} onClick={()=>seek((pending.current??frame)+1)}>Next frame →</button>
    </div>
    <div className="fcStrip">{thumbs.map((content,i)=>
      <button type="button" key={i} disabled={!ready} aria-current={Math.floor(frame/fps)===i?"true":undefined} onClick={()=>seek(i*fps)}>
        <Thumb content={content}/>{i} s
      </button>)}</div>
    <div className="fcVRow"><b>Frame difference</b><span>{scores[frame].toFixed(1)}% · Amber ≥ 20% · Purple bands mark dark frames</span></div>
    <div className="fcGraph">
      <svg viewBox={"0 0 "+count+" 100"} preserveAspectRatio="none" aria-hidden="true">
        {ranges.map(([a,b])=><rect key={a} x={a} y="0" width={b-a+1} height="100" fill="#885cc977"/>)}
        {scores.map((s,i)=><rect key={i} x={i} y={100-s} width="1" height={s} fill={s>=20?"#ffbf63":"#56dabe"}/>)}
        <line x1="0" x2={count} y1="80" y2="80" stroke="#ffbf6399" strokeDasharray="2 2"/>
      </svg>
      <span style={{left:100*(frame+.5)/count+"%"}}/>
      <input type="range" aria-label="Seek preview frame" min="0" max={count-1} step="1" disabled={!ready} value={frame}
        aria-valuetext={"Frame "+(frame+1)+" at "+seconds(frame)} onChange={e=>seek(Number(e.target.value))}/>
    </div>
    <div className="fcVRow"><span>0 s</span><span>{seconds(count)}</span></div>
    <details><summary>Possible scene changes · {peaks.length}</summary>
      <small>Local peaks in mean absolute brightness difference between adjacent frames. Motion or lighting can also cause a peak.</small>
      {peaks.map(i=><button type="button" key={i} disabled={!ready} onClick={()=>seek(i)}>{seconds(i)} · {scores[i]}%</button>)}
    </details>
    <details><summary>Dark intervals · {ranges.length}</summary>
      <small>At least 90% of sampled pixels have brightness at or below 24 of 255. Includes dark scenes and borders.</small>
      {ranges.map(([a,b])=><button type="button" key={a} disabled={!ready} onClick={()=>seek(a)}>{seconds(a)} – {seconds(b+1)}</button>)}
    </details>
    <small>Times and frame numbers refer to the muted preview. Measurements use reduced watermarked frames with the footer cropped. Confirm findings against the original recording.</small>
  </section>;
}
