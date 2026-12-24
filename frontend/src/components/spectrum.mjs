import {envelope} from "./wave.mjs";

export function inspect(samples,rate){
  const info=envelope([samples],rate);
  const size=Math.max(1,Math.round(rate*.02)),quiet=[];
  let sum=0,start=null;
  function finish(end){
    if(start!==null&&end-start>=rate*.3)quiet.push([start/rate,end/rate]);
    start=null;
  }
  for(let i=0;i<samples.length;i+=size){
    const end=Math.min(i+size,samples.length);
    let energy=0;
    for(let j=i;j<end;j++)energy+=samples[j]**2;
    sum+=energy;
    if(energy/(end-i)<1e-5)start??=i;
    else finish(i);
  }
  finish(samples.length);
  return {...info,quiet,rms:Math.sqrt(sum/samples.length),samples};
}

// 512-point Hann-windowed FFT. Return one-sided amplitudes in dBFS.
// Use evenly spaced window centers to align columns with the player timeline.
export function spectrum(samples){
  const n=512,height=n/2,width=Math.max(1,Math.ceil(samples.length/192));
  const values=new Float32Array(width*height),re=new Float64Array(n),im=new Float64Array(n);
  const win=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/n));
  const cos=win.map((_,i)=>Math.cos(-2*Math.PI*i/n)),sin=win.map((_,i)=>Math.sin(-2*Math.PI*i/n));
  for(let x=0;x<width;x++){
    const offset=Math.floor((x+.5)*samples.length/width)-height;
    im.fill(0);
    for(let i=0,j=0;i<n;i++){
      re[j]=(samples[offset+i]||0)*win[i];
      let bit=height;
      while(bit&&(j&bit)){j^=bit;bit>>=1}
      j|=bit;
    }
    for(let len=2;len<=n;len*=2){
      for(let base=0;base<n;base+=len)for(let k=0;k<len/2;k++){
        const a=base+k,b=a+len/2,w=k*n/len;
        const r=re[b]*cos[w]-im[b]*sin[w],t=re[b]*sin[w]+im[b]*cos[w];
        re[b]=re[a]-r;im[b]=im[a]-t;re[a]+=r;im[a]+=t;
      }
    }
    for(let i=0;i<height;i++){
      const amplitude=Math.hypot(re[i],im[i])*(i?4:2)/n;
      values[x*height+i]=20*Math.log10(Math.max(1e-6,amplitude));
    }
  }
  return {values,width,height};
}
