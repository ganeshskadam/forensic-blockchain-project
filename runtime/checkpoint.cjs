const fs=require("node:fs");
const {provider,contract}=require("../backend/src/blockchain");
const file="runtime/state/checkpoint.json";
async function check(){
  const block=await provider.getBlock("latest");
  if(fs.existsSync(file)){
    const prior=JSON.parse(fs.readFileSync(file));
    if((await provider.getBlock(prior.height))?.hash!==prior.hash) throw Error("Prior block changed");
    if(prior.tx && (await provider.getTransactionReceipt(prior.tx))?.blockHash!==prior.hash)
      throw Error("Prior receipt missing");
    console.log("Prior block and receipt checked",prior.height);
  }
  const evidence=Number(await contract.getTotalEvidenceCount());
  const snapshot={height:block.number,hash:block.hash,tx:block.transactions[0],evidence};
  fs.writeFileSync(file+".tmp",JSON.stringify(snapshot));
  fs.renameSync(file+".tmp",file);
  console.log("Demo checkpoint",snapshot);
}
check().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>provider.destroy());
