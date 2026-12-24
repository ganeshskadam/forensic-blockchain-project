export function regions(frames){
  const groups=[];
  for(const frame of frames){
    const last=groups.at(-1);
    if(last&&last[1]+1===frame)last[1]=frame;
    else groups.push([frame,frame]);
  }
  return groups;
}
export function changes(scores){
  const hits=[];
  for(let i=1;i<scores.length;i++){
    if(scores[i]>=20&&scores[i]>scores[i-1]&&scores[i]>=(scores[i+1]??0))hits.push(i);
  }
  return hits;
}
export const clamp=(n,count)=>Math.min(count-1,Math.max(0,n));
