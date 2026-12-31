// Map screening pixel edges through the EXIF transform and preview padding.
// The canvas applies viewer rotation after this conversion.
function orient(x,y,n){
  return [[x,y],[1-x,y],[1-x,1-y],[x,1-y],[y,x],[1-y,x],[1-y,1-x],[y,1-x]][n-1];
}

export function regions(row,info,canvas){
  const rules=row?.expert_rules,g=rules?.image_grid;
  if(!g||rules.category!=="image"||!Array.isArray(rules.review_points)||
     !/^[a-f0-9]{64}$/i.test(row.analyzed_sha256??"")||
     String(info?.verifiedHash).toLowerCase()!==String(row.analyzed_sha256).toLowerCase()||
     !Array.isArray(info?.frame)||!Array.isArray(g.source))return [];
  const [left,top,w,h]=info.frame, o=g.orientation;
  if(![left,top,w,h,g.width,g.height,o].every(Number.isSafeInteger)||
     o<1||o>8||o!==info.orientation||g.width<1||g.height<1||w<1||h<1||
     info.width!==g.source[0]||info.height!==g.source[1]||
     top!==0||left!==Math.floor((canvas.width-w)/2)||canvas.width!==Math.max(w,640)||
     canvas.height!==h+30)return [];
  function map(box){
    if(!Array.isArray(box)||box.length!==4||!box.every(Number.isSafeInteger))return null;
    const [x,y,b,d]=box;
    if(Math.min(x,y,b,d)<0||x>=g.width||y>=g.height||x+b>g.width||y+d>g.height||(!b!==!d))return null;
    const [a,c]=orient(x/g.width,y/g.height,o);
    const [e,f]=orient((x+b)/g.width,(y+d)/g.height,o);
    return [left+Math.min(a,e)*w,top+Math.min(c,f)*h,Math.abs(e-a)*w,Math.abs(f-c)*h];
  }
  return rules.review_points.slice(0,24).flatMap(p=>{
    if(!Array.isArray(p?.boxes)||![1,2].includes(p.boxes.length))return [];
    const boxes=p.boxes.map(map);
    return boxes.every(Boolean)?[{boxes,where:String(p.where),detail:String(p.detail)}]:[];
  });
}

export function outline(ctx,canvas,source,angle,boxes){
  ctx.save();
  ctx.translate(canvas.width/2,canvas.height/2);
  ctx.rotate(angle*Math.PI/180);
  ctx.translate(-source.width/2,-source.height/2);
  boxes.forEach(([x,y,w,h],i)=>{
    ctx.beginPath();
    if(w)ctx.rect(x,y,w,h);
    else ctx.arc(x,y,9,0,Math.PI*2);
    ctx.strokeStyle="#091624";ctx.lineWidth=5;ctx.stroke();
    ctx.strokeStyle=i?"#47f3ff":"#ffc34a";ctx.lineWidth=2.5;ctx.stroke();
  });
  ctx.restore();
}
