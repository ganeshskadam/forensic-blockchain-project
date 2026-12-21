/** Record the relation between old database references and this replica's receipts. */
const fs=require("node:fs");
const pool=require("../backend/src/db");
const {provider,contract}=require("../backend/src/blockchain");
const file="runtime/state/replay.json";
async function main(){
  if(fs.existsSync(file)){
    const prior=JSON.parse(fs.readFileSync(file));
    for(const row of prior.records){
      const receipt=await provider.getTransactionReceipt(row.replay_tx);
      if(receipt?.status!==1 || receipt.blockHash!==row.replay_block_hash ||
        receipt.to.toLowerCase()!==prior.contract.toLowerCase()) throw Error("Replica receipt missing or changed");
    }
    console.log("Replica receipt history verified",prior.records.length);
    return;
  }
  if(process.env.INIT_REPLICA!=="yes") throw Error("Missing replay manifest");
  const evidence=(await pool.query("SELECT evidence_id,sha256_hash,blockchain_tx_hash,contract_address FROM evidence ORDER BY evidence_id")).rows;
  const custody=(await pool.query("SELECT custody_id,evidence_id,action,performed_by,transferred_to,notes,blockchain_tx_hash FROM custody_history ORDER BY evidence_id,performed_at,custody_id")).rows;
  const registrations=await contract.queryFilter(contract.filters.EvidenceRegistered(),0);
  const events=await contract.queryFilter(contract.filters.CustodyEventRegistered(),0);
  const records=[];
  function record(row,log,kind){
    if(!log) throw Error("Missing replica event");
    records.push({kind,evidence_id:row.evidence_id,custody_id:row.custody_id,
      prior_tx:row.blockchain_tx_hash,prior_contract:row.contract_address,
      replay_tx:log.transactionHash,replay_block_hash:log.blockHash,
      replay_log_index:log.index,replay_timestamp:log.args.timestamp.toString()});
  }
  for(const row of evidence){
    const found=registrations.filter(l=>l.args.evidenceId===row.evidence_id && l.args.sha256Hash===row.sha256_hash);
    if(found.length!==1) throw Error("Registration provenance mismatch");
    record(row,found[0],"registration");
  }
  const indices=new Map();
  for(const row of custody){
    const i=indices.get(row.evidence_id)||0;
    const log=events.filter(l=>l.args.evidenceId===row.evidence_id)[i];
    const digest=require("node:crypto").createHash("sha256").update(
      [row.evidence_id,row.action,row.performed_by,row.transferred_to||"",row.notes||""].join("|")).digest("hex");
    if(!log || log.args.action!==row.action || log.args.eventHash!=="0x"+digest) throw Error("Custody provenance mismatch");
    record(row,log,"custody");
    indices.set(row.evidence_id,i+1);
  }
  if(registrations.length!==evidence.length || events.length!==custody.length) throw Error("Unexpected replica events");
  const data={mode:"LOCAL_REPLICA",contract:await contract.getAddress(),
    genesis:(await provider.getBlock(0)).hash,recorded_at:new Date().toISOString(),records};
  fs.writeFileSync(file+".tmp",JSON.stringify(data,null,2),{mode:0o600});
  fs.renameSync(file+".tmp",file);
  console.log("Saved reconstructed event provenance",records.length);
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{await pool.end();provider.destroy()});
