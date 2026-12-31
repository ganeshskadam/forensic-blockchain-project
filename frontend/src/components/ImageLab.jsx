import {useEffect,useRef,useState,useMemo} from "react";
import {histogram,pixel} from "./imageLab.mjs";
import "./ImageLab.css";
import {regions,outline} from "./regions.mjs";

function Histogram({source}){
  const lines=useMemo(()=>{
    const {width:w,height:h}=source;
    const bins=histogram(source.getContext("2d").getImageData(0,0,w,h).data);
    const max=Math.log1p(Math.max(...bins.flatMap(b=>Array.from(b))));
    return bins.map(b=>Array.from(b,(n,i)=>i+","+(99-97*Math.log1p(n)/max)).join(" "));
  },[source]);
  return <div className="fcBins">
    <b>RGB histogram</b> · Log count
    <svg role="img" aria-label="Preview channel intensity distribution" viewBox="0 0 256 100" preserveAspectRatio="none">
      {lines.map((points,i)=><polyline key={i} points={points} fill="none" stroke={["#ff8388","#63ebb0","#76acff"][i]} strokeWidth="1.4" vectorEffect="non-scaling-stroke"/>)}
    </svg>
    <div><span>0 · Dark</span><span>255 · Light</span></div>
  </div>;
}

export default function ImageLab({latest,source,info,ela,angle,zoom}){
  const view=useRef(null),lens=useRef(null);
  const [light,L]=useState(100),[contrast,C]=useState(100),[split,S]=useState(50);
  const [mode,M]=useState("preview"),[map,setMap]=useState(null);
  const [point,P]=useState([Math.floor(source.width/2),Math.floor(source.height/2)]);
  const marks=useMemo(()=>regions(latest,info,source),[latest,info,source]);
  const [choice,select]=useState(0);
  const active=choice?.record===latest?marks[choice.index]:null;
  const maps=info?.maps||{};
  const layers={noise:maps.noise,edges:maps.edges,repeat:maps.repeat,ela};
  const names={repeat:"Repeated regions",noise:"Noise residual",edges:"Edges",ela:"Error Level Analysis",adjust:"Adjusted"};
  const encoded=layers[mode];
  const [x,y]=point;
  const rgb=Array.from(source.getContext("2d").getImageData(x,y,1,1).data.slice(0,3));
  const hex="#"+rgb.map(v=>v.toString(16).padStart(2,"0")).join("").toUpperCase();
  useEffect(()=>{
    setMap(null);
    if(!encoded)return;
    let alive=true,bmp;
    (async()=>{
      try{
        bmp=await createImageBitmap(new Blob([Uint8Array.from(atob(encoded),v=>v.charCodeAt(0))],{type:"image/jpeg"}));
        if(alive)setMap({bmp,encoded});else bmp.close();
      }catch{if(alive)setMap(false)}
    })();
    return ()=>{alive=false;bmp?.close()};
  },[encoded]);
  useEffect(()=>{
    const c=view.current,swap=angle%180!==0;
    c.width=swap?source.height:source.width;c.height=swap?source.width:source.height;
    const ctx=c.getContext("2d");
    function draw(img){
      ctx.save();ctx.translate(c.width/2,c.height/2);ctx.rotate(angle*Math.PI/180);
      ctx.drawImage(img,-source.width/2,-source.height/2);ctx.restore();
    }
    draw(source);
    if(mode!=="preview"&&mode!=="spectrum"){
      const start=Math.round(c.width*split/100);
      ctx.save();ctx.beginPath();ctx.rect(start,0,c.width-start,c.height);ctx.clip();
      if(mode==="adjust")ctx.filter="brightness("+light+"%) contrast("+contrast+"%)";
      draw(encoded&&map?.encoded===encoded?map.bmp:source);
      ctx.restore();
      if(split>0&&split<100){ctx.fillStyle="#fff";ctx.fillRect(start,0,2,c.height)}
    }
    if(active)outline(ctx,c,source,angle,active.boxes);
    return ()=>{c.width=0};
  },[angle,source,mode,light,contrast,split,map,encoded,active]);
  useEffect(()=>{
    const c=lens.current,ctx=c.getContext("2d");
    ctx.imageSmoothingEnabled=false;ctx.fillStyle="#050f1b";ctx.fillRect(0,0,150,150);
    ctx.drawImage(source,x-7,y-7,15,15,0,0,150,150);
    ctx.strokeStyle="#fff";ctx.strokeRect(69.5,69.5,11,11);
    return ()=>ctx.clearRect(0,0,150,150);
  },[x,y,source]);
  function sample(e){
    const c=view.current,r=c.getBoundingClientRect();
    const at=(v,n)=>Math.max(0,Math.min(n-1,Math.floor(v*n)));
    P(pixel(at((e.clientX-r.left)/r.width,c.width),at((e.clientY-r.top)/r.height,c.height),source.width,source.height,angle));
  }
  const guard={draggable:false,onContextMenu:e=>e.preventDefault()};
  return <section className="fcLab">
    <div className="fcOptions">
      <b>Image inspection</b>
      {info&&<span>Source · {info.format} · {info.width} × {info.height} · {info.mode}</span>}
      <span>Preview · {source.width} × {source.height}</span>
    </div>
    <div className="fcOptions">
      <button type="button" aria-pressed={mode==="preview"} onClick={()=>M("preview")}>Preview</button>
      <button type="button" aria-pressed={mode==="adjust"} onClick={()=>M("adjust")}>Adjust</button>
      {Object.keys(layers).filter(key=>layers[key]).map(key=><button type="button" key={key} aria-pressed={mode===key} onClick={()=>M(key)}>{names[key]}</button>)}
      {maps.spectrum&&<button type="button" aria-pressed={mode==="spectrum"} onClick={()=>M("spectrum")}>Frequency spectrum</button>}
      <button type="button" onClick={()=>{M("preview");L(100);C(100);S(50)}}>Reset adjustments</button>
    </div>
    {mode==="adjust"&&<div className="fcOptions">
      <label>Brightness {light}%<input type="range" min="20" max="200" value={light} onChange={e=>L(+e.target.value)}/></label>
      <label>Contrast {contrast}%<input type="range" min="20" max="200" value={contrast} onChange={e=>C(+e.target.value)}/></label>
    </div>}
    {mode==="spectrum"&&maps.spectrum&&<div className="fcSpectrumPanel">
      <b>Frequency spectrum · central {maps.crop} × {maps.crop} pixels</b>
      <img {...guard} src={"data:image/jpeg;base64,"+maps.spectrum} alt="Log magnitude of the central crop’s 2D Fourier transform"/>
      <small>Low frequencies sit near the center. Bright pairs can indicate repeated texture. Mean removed · Hann window · oriented preview before viewer rotation.</small>
    </div>}
    {mode!=="preview"&&mode!=="spectrum"&&<label>Left · Preview {split}%　 Right · {names[mode]} {100-split}%
      <input type="range" aria-label="Comparison split" value={split} onChange={e=>S(+e.target.value)}/>
    </label>}
    {encoded&&map?.encoded!==encoded&&<p role="status">{map===false?"Layer unavailable. Showing preview.":"Preparing layer…"}</p>}
    {mode==="ela"&&<small>JPEG quality 90 · Recompression differences amplified 12× before resizing. Bright edges can occur naturally.</small>}
    {mode==="repeat"&&<small>Teal and yellow mark {maps.pairs} matching pairs of 16 × 16 textured tiles at one shared offset. Natural patterns and logos can repeat. Resizing and compression can hide matches.</small>}
    {mode==="preview"&&Number.isInteger(maps.pairs)&&<small>Strongest repeated pattern · {maps.pairs} matching tile pairs on the preview. The overlay requires four pairs and available preview space.</small>}
    {mode==="preview"&&!maps.edges&&<small>Some maps are unavailable for this image. Check image size, preview limits and NumPy.</small>}
    {mode==="preview"&&!ela&&<small>ELA requires a compatible JPEG up to 12 megapixels within the preview size limit.</small>}
    {["noise","edges","spectrum"].includes(mode)&&<div className="fcMapKey">
      <span>{mode==="spectrum"?"−80 dB":"0"}</span><i/><span>{mode==="noise"?"24+ levels":mode==="edges"?"64+ levels/pixel":"0 dB · peak"}</span>
      <small>{mode==="noise"?"Absolute difference from a 1 px Gaussian blur. Detail and compression also contribute.":mode==="edges"?"Brightness gradient magnitude. Strong edges can occur naturally.":"Relative magnitude within this crop. The watermarked preview is below."} Computed before watermarking on a resized preview. These patterns cannot establish AI origin or tampering.</small>
    </div>}
    {marks.length>0?<div className="fcRegionTools">
      <div className="fcOptions"><b>Screening #{latest.analysis_id} · Inspect regions</b>
        {marks.length>1&&<button type="button" onClick={()=>{const index=active?(choice.index+1)%marks.length:0;select({record:latest,index});const [x,y,w,h]=marks[index].boxes[0];P([Math.min(source.width-1,Math.floor(x+w/2)),Math.min(source.height-1,Math.floor(y+h/2))])}}>{active?"Next region":"First region"}</button>}
        <button type="button" aria-pressed={!active} onClick={()=>select(null)}>Hide marks</button>
        {marks.map((mark,i)=><button type="button" key={i} aria-pressed={active===mark}
          onClick={()=>{select({record:latest,index:i});const [x,y,w,h]=mark.boxes[0];
            P([Math.min(source.width-1,Math.floor(x+w/2)),Math.min(source.height-1,Math.floor(y+h/2))])}}>
          {i+1} · {mark.boxes.length===2?"Pair":"Region"}</button>)}
      </div>
      {active?<div role="status"><b>{active.where}</b> · {active.detail}
        <small>Amber marks the first location. Cyan marks its partner when present. Circles indicate feature centres. Locations are approximate.</small>
      </div>:<small>Select a finding to mark it on the preview. Marks leave the evidence and pixel readings unchanged.</small>}
    </div>:latest?.expert_rules?.review_points?.length>0?<small>Overlay unavailable. Check the saved hash and run current screening for region coordinates.</small>:null}
    <div className="v4frame">
      <canvas ref={view} {...guard} role="img" aria-label="Evidence image. Move the pointer or tap to inspect a pixel." onPointerMove={sample} onPointerDown={sample}
        style={{display:"block",cursor:"crosshair",width:zoom*100+"%",height:"auto",maxWidth:"none"}}/>
    </div>
    <small>Move the pointer or tap the image. The lens, RGB values and histogram use the unadjusted watermarked preview, including its borders.</small>
    <div className="fcInspect">
      <canvas ref={lens} {...guard} width="150" height="150" aria-label="10 times magnified pixel grid"/>
      <div><b>Pixel · 10×</b><p>X {x} · Y {y}</p>
        <span style={{backgroundColor:hex}} className="fcSwatch"/> {hex}
        <p>R {rgb[0]}　G {rgb[1]}　B {rgb[2]}</p></div>
      <Histogram source={source}/>
    </div>
  </section>;
}
