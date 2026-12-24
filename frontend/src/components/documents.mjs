// Parse only complete previews. Keep quoted newlines and empty fields.
export function csv(text){
  const rows=[];
  let row=[],field="",quoted=false,closed=false;
  function cell(){
    row.push(field);
    if(row.length>100)throw Error("Too many columns");
    field="";closed=false;
  }
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){
      if(c!=='"')field+=c;
      else if(text[i+1]==='"'){field+='"';i++}
      else{quoted=false;closed=true}
    }else if(c===",")cell();
    else if(c==="\n"||c==="\r"){
      if(c==="\r"&&text[i+1]==="\n")i++;
      cell();rows.push(row);row=[];
    }else if(closed)throw Error("Unexpected character");
    else if(c==='"'){
      if(field)throw Error("Unexpected quote");
      quoted=true;
    }else field+=c;
  }
  if(quoted)throw Error("Incomplete field");
  if(row.length||field||closed){cell();rows.push(row)}
  return rows;
}

// Validate with JSON.parse, then keep original number literals and duplicate keys.
export function tree(text){
  JSON.parse(text);
  const parts=text.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g);
  let i=0,nodes=0;
  function read(depth,key){
    if(depth>24||++nodes>1200)throw Error("Tree limit");
    const token=parts[i++];
    if(token!=="{"&&token!=="[")return {key,token};
    const object=token==="{",end=object?"}":"]",children=[];
    while(parts[i]!==end){
      const name=object?parts[i++]:String(children.length);
      if(object)i++;
      children.push(read(depth+1,name));
      if(parts[i]===",")i++;
    }
    i++;
    return {key,token:token+end,children};
  }
  return read(0,"Root");
}
export function indicators(text){
  const found=new Map();
  const patterns=[
    ["Email",/[\w.%+-]+@[\w.-]+\.[a-z]{2,}\b/gi],
    ["URL",/https?:\/\/[^\s<>"']+/gi],
    ["IPv4",/\b(?:\d{1,3}\.){3}\d{1,3}\b/g]
  ];
  for(const [type,pattern] of patterns){
    for(const hit of text.matchAll(pattern)){
      const value=hit[0];
      if(type==="IPv4"&&value.split(".").some(v=>Number(v)>255))continue;
      const k=type+" "+value;
      if(!found.has(k))found.set(k,{type,value,count:0});
      found.get(k).count++;
    }
  }
  return [...found.values()];
}
export function ranges(text,term){
  if(!term)return [];
  const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  return [...text.matchAll(new RegExp(escaped,"gi"))].map(m=>m.index);
}
