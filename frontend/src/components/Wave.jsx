import {useEffect,useRef,useState} from "react";
import Spectrum from "./Spectrum";
import {inspect} from "./spectrum.mjs";
import {level} from "./wave.mjs";
import "./Wave.css";

export default function Wave({file,player}){
  const [wave,set]=useState(null),[time,tick]=useState(0),[zoom,scale]=useState(1);
  const [channel,choose]=useState(0),[show,display]=useState(true);
  const view=useRef(null);
  useEffect(()=>{
    let alive=true;
    const audio=player.current;
    let frame;
    function update(){
      cancelAnimationFrame(frame);
      tick(audio.currentTime);
      if(!audio.paused&&!audio.ended)frame=requestAnimationFrame(update);
    }
    const events=["playing","seeked","pause","ended"];
    events.forEach(e=>audio.addEventListener(e,update));
    async function decode(){
      try{
        const bytes=Uint8Array.from(atob(file.content),s=>s.charCodeAt(0));
        const context=new OfflineAudioContext(1,1,22050);
        const buffer=await context.decodeAudioData(bytes.buffer);
        if(alive)set(Array.from({length:buffer.numberOfChannels},(_,i)=>inspect(buffer.getChannelData(i),buffer.sampleRate)));
      }catch{if(alive)set(false)}
    }
    decode();
    return ()=>{alive=false;cancelAnimationFrame(frame);events.forEach(e=>audio.removeEventListener(e,update))};
  },[file,player]);
  useEffect(()=>{
    if(!wave)return;
    const box=view.current,x=time/wave[0].duration*box.scrollWidth;
    if(x<box.scrollLeft||x>box.scrollLeft+box.clientWidth)box.scrollLeft=Math.max(0,x-box.clientWidth/3);
  },[time,zoom,wave]);
  if(!wave)return <small>{wave===false?"Waveform unavailable in this browser. Playback remains available.":"Reading preview amplitude…"}</small>;
  const {bins,peak,at,duration,rms,quiet,samples}=wave[channel];
  const low=quiet.reduce((total,[a,b])=>total+b-a,0);
  const pos=Math.min(100,time/duration*100);
  function seek(t){player.current.currentTime=Math.max(0,Math.min(t,duration))}
  return <div className="fcWave">
    <div><b>Audio analysis</b>
      {wave.length===1?<span>Mono preview</span>:<select aria-label="Preview channel" value={channel} onChange={e=>choose(Number(e.target.value))}><option value="0">Left channel</option><option value="1">Right channel</option></select>}<strong>{time.toFixed(2)} / {duration.toFixed(2)} s</strong>
      <select aria-label="Waveform zoom" value={zoom} onChange={e=>scale(Number(e.target.value))}>
        {[1,2,4,8].map(z=><option key={z} value={z}>{z}× zoom</option>)}
      </select>
    </div>
    <div className="fcReadings">
      <span>Sample peak <strong>{level(peak)}</strong></span>
      <span>RMS <strong>{level(rms)}</strong></span>
      <span>Quiet <strong>{low.toFixed(2)} s</strong></span>
      <button type="button" aria-pressed={show} onClick={()=>display(!show)}>{show?"Hide":"Show"} spectrogram</button>
    </div>
    <div ref={view} className="fcScroll">
      <div style={{width:zoom*100+"%",position:"relative",cursor:"crosshair"}}
        role="slider" aria-label="Seek audio preview" tabIndex={0} aria-valuemin={0} aria-valuemax={duration} aria-valuenow={Math.min(time,duration)}
        aria-valuetext={time.toFixed(2)+" seconds"}
        onKeyDown={e=>{
          const points={ArrowLeft:time-.1,ArrowRight:time+.1,Home:0,End:duration};
          if(Object.hasOwn(points,e.key)){e.preventDefault();seek(points[e.key])}
        }}
        onClick={e=>{const rect=e.currentTarget.getBoundingClientRect();seek((e.clientX-rect.left)/rect.width*duration)}}>
        <div className="fcTrack">
          <Plot bins={bins} peak={peak}/>
          {quiet.map(([a,b])=><span className="fcQuiet" key={a} style={{left:a/duration*100+"%",width:(b-a)/duration*100+"%"}}/>)}
          {show&&<Spectrum samples={samples}/>}
        <div className="fcPlayed" style={{width:pos+"%"}}/>
        {peak>0&&<i style={{left:at/duration*100+"%"}}/>}
        </div>
        <div className="fcTicks">{Array.from({length:4*zoom+1},(_,i)=><span key={i}>{(i*duration/(4*zoom)).toFixed(1)}s</span>)}</div>
      </div>
    </div>
    {show&&<div className="fcLegend"><span>Frequency · 0 Hz at bottom to 11 kHz at top</span>
      <span>−80 <span className="fcScale"/> 0 dBFS</span></div>}
    <div>{peak>0?<button type="button" onClick={()=>seek(at)}>Jump to peak · {at.toFixed(2)} s · {level(peak)}</button>:<b>Silent preview</b>}
      <small>Click to seek · Arrow keys move 0.1 s</small></div>
    <details>
      <summary>Quiet regions · {quiet.length}</summary>
      <small>Purple bands mark at least 0.30 s below −50 dBFS RMS in 20 ms windows. Low levels alone do not establish an edit.</small>
      {quiet.map(([a,b])=><button type="button" key={a} onClick={()=>seek(a)}>{a.toFixed(2)}–{b.toFixed(2)} s</button>)}
    </details>
    <small>Amber marks the peak. Waveform height is relative to the selected channel. Measurements use the 22.05 kHz MP3 preview only. Playback includes all preview channels.</small>
  </div>;
}
import {memo} from "react";
const Plot=memo(function Plot({bins,peak}){
  const lines=Array.from(bins,(v,i)=>{
    const h=peak?60*v/peak:0;
    return "M"+(i+.5)+" "+(64-h)+"v"+(2*h);
  }).join("");
  return <svg viewBox={"0 0 "+bins.length+" 128"} preserveAspectRatio="none" aria-hidden="true">
    <path d={"M0 64H"+bins.length} stroke="#58768c"/>
    <path d={lines} stroke="#5ce2c2" strokeWidth="1.1"/>
  </svg>;
});
