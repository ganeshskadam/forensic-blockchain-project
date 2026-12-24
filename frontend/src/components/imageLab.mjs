export function histogram(rgba){
  const bins=Array.from({length:3},()=>new Uint32Array(256));
  for(let i=0;i<rgba.length;i+=4)for(let c=0;c<3;c++)bins[c][rgba[i+c]]++;
  return bins;
}
export function pixel(x,y,w,h,angle){
  if(angle===90)return [y,h-1-x];
  if(angle===180)return [w-1-x,h-1-y];
  if(angle===270)return [w-1-y,x];
  return [x,y];
}
