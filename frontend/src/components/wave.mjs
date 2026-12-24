// Track absolute sample peaks across all decoded preview channels.
export function envelope(channels,rate){
  const n=channels[0].length,count=Math.min(1800,n),bins=new Float32Array(count);
  let peak=0,index=0;
  for(const channel of channels){
    for(let i=0;i<n;i++){
      const value=Math.abs(channel[i]),k=Math.floor(i*count/n);
      if(value>bins[k])bins[k]=value;
      if(value>peak){peak=value;index=i}
    }
  }
  return {bins,peak,at:index/rate,duration:n/rate};
}
export const level=x=>x>0?(20*Math.log10(x)).toFixed(1)+" dBFS":"−∞ dBFS";
