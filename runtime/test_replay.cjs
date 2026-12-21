const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const prior="0x"+"1".repeat(64), hash="a".repeat(64);
for(const custody of [true,false]) test(custody?"custody replay":"registration replay", async()=>{
 const j={evidence_id:"x",custody_id:3,action:"collected",request_id:"req",contract_address:"old",auditDbContract:"old",blockchain_tx_hash:custody?"journal":prior,auditDbTx:prior,blockchain_block_number:7,sha256_hash:hash,event_hash:hash,blockchain_event_index:0};
 const rec={kind:custody?"custody":"registration",evidence_id:"x",custody_id:3,prior_tx:prior,prior_contract:"old",replay_tx:"tx",replay_block_hash:"block",replay_timestamp:"9",replay_log_index:0};
 const m={exports:{}};
 const readFileSync=()=>JSON.stringify({mode:"LOCAL_REPLICA",contract:"new",genesis:"genesis",records:[rec]});
 function execFileSync(_,args){
   const row=args[2].endsWith("journal")?j:{...j,blockchain_tx_hash:prior};
   return "COPY public.t ("+Object.keys(row).join(", ")+") FROM stdin;\n"+Object.values(row).join("\t")+"\n\\.\n";
 }
 vm.runInNewContext(fs.readFileSync("backend/scripts/verifyJournalReplay.js","utf8"),{module:m,__dirname,require:n=>n==="node:fs"?{readFileSync}:n==="node:child_process"?{execFileSync}:require(n)});
 const args={evidenceId:"x",timestamp:9,sha256Hash:hash,action:"collected",eventHash:"0x"+hash};
 const c={getAddress:async()=>"new",getCustodyEvent:async()=>args,interface:{parseLog:()=>({name:custody?"CustodyEventRegistered":"EvidenceRegistered",args})}};
 const p={getBlock:async n=>({hash:n?"block":"genesis",timestamp:9}),getTransactionReceipt:async()=>({status:1,hash:"tx",to:"new",blockNumber:4,blockHash:"block",logs:[{index:0,address:"new"}]})};
 const verify=(issues=[])=>m.exports(j,["contract_match",...issues],c,p,5,custody);
 assert.equal(await verify(),true);
 assert.equal(await verify(["physical_file_hash"]),false);
 j.auditDbTx="changed";assert.equal(await verify(),false);j.auditDbTx=prior;
 p.getTransactionReceipt=async()=>null;assert.equal(await verify(),false);
});
