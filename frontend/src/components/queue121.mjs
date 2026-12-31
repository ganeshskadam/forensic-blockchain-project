export async function processQueue(rows,stopped,processOne){
  for(const item of rows){
    if(stopped())break;
    if(item.state==="pending")await processOne(item);
  }
}
