import {memo,useEffect,useRef} from "react";
import {spectrum} from "./spectrum.mjs";

const colors=[[7,17,32],[35,43,99],[19,125,157],[58,224,186],[255,220,117]];
export default memo(function Spectrum({samples}){
  const ref=useRef(null);
  useEffect(()=>{
    const canvas=ref.current,ctx=canvas.getContext("2d");
    if(!ctx)return;
    const {values,width,height}=spectrum(samples);
    canvas.width=width;canvas.height=height;
    const image=ctx.createImageData(width,height);
    for(let x=0;x<width;x++)for(let y=0;y<height;y++){
      const v=Math.max(0,Math.min(4,(values[x*height+y]+80)/20)),k=Math.min(3,Math.floor(v));
      const pos=((height-1-y)*width+x)*4;
      for(let i=0;i<3;i++)image.data[pos+i]=colors[k][i]+(colors[k+1][i]-colors[k][i])*(v-k);
      image.data[pos+3]=255;
    }
    ctx.putImageData(image,0,0);
    return ()=>{canvas.width=0};
  },[samples]);
  return <canvas ref={ref} className="fcFrequency" aria-label="Frequency over time, zero to 11 kilohertz" role="img" draggable={false} onContextMenu={e=>e.preventDefault()}/>;
});
