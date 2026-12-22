// Original findings remain in the report. Only independently checked historical
// discrepancies may return review code 2. Missing proof fails closed.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const state = path.resolve(__dirname, "../../runtime/state");
const tables = new Map();
const same = (a,b) => Boolean(a && b && String(a).toLowerCase() === String(b).toLowerCase());
function baseline(table) {
    if (tables.has(table)) return tables.get(table);
    const dump = execFileSync("pg_restore", ["--data-only", "--table", table,
        "--file=-", path.join(state,"baseline.dump")],
        {encoding:"utf8",maxBuffer:64*1024*1024,stdio:["ignore","pipe","pipe"]});
    let fields;
    const rows=[];
    for (const line of dump.split("\n")) {
        if (line.startsWith("COPY ")) {
            fields=line.match(/\((.*?)\)/)[1].split(",").map(x=>x.trim().replaceAll('"',''));
        } else if (line==="\\.") fields=null;
        else if (fields) {
            const values=line.split("\t");
            rows.push(Object.fromEntries(fields.map((k,i)=>[k,values[i]])));
        }
    }
    tables.set(table,rows);
    return rows;
}
function one(rows, predicate) {
    const hits=rows.filter(predicate);
    if (hits.length!==1) throw Error("Missing or ambiguous reference");
    return hits[0];
}
async function verify(j, issues, contract, provider, height, custody) {
    const allowed=custody ?
        ["contract_match","custody_transaction_match","Journal contract address mismatch"] :
        ["contract_match","receipt_success","receipt_contract","block_number_match",
         "transaction_available","transaction_arguments","registration_event","canonical_block","blockchain_event_timestamp"];
    if (!issues.includes("contract_match") || issues.some(x=>!allowed.includes(x))) return false;
    const address=await contract.getAddress();
    if (same(j.contract_address,address)) return false;
    const manifest=JSON.parse(fs.readFileSync(path.join(state,"replay.json"),"utf8"));
    if (manifest.mode!=="LOCAL_REPLICA" || !same(manifest.contract,address) ||
        !same(manifest.genesis,(await provider.getBlock(0)).hash)) return false;
    const match=r=>r.evidence_id===j.evidence_id &&
        (!custody || String(r.custody_id)===String(j.custody_id));
    const record=one(manifest.records,r=>match(r)&&r.kind===(custody?"custody":"registration"));
    const prior=one(baseline(custody?"custody_history":"evidence"),match);
    const old=one(baseline(custody?"custody_transaction_journal":"evidence_registration_journal"),match);
    if (!same(old.contract_address,j.contract_address) || !same(old.blockchain_tx_hash,j.blockchain_tx_hash) ||
        !same(prior.blockchain_tx_hash,record.prior_tx) || !same(prior.blockchain_tx_hash,j.auditDbTx) ||
        String(old.blockchain_block_number)!==String(j.blockchain_block_number) ||
        !/^0x[a-f0-9]{64}$/i.test(record.prior_tx)) return false;
    if (custody ? (!same(old.request_id,j.request_id) || !same(old.event_hash,j.event_hash) ||
        String(old.blockchain_event_index)!==String(j.blockchain_event_index)) :
        (!same(old.sha256_hash,j.sha256_hash) || !same(j.auditDbContract,j.contract_address) ||
         !same(prior.contract_address,j.contract_address) || !same(record.prior_contract,j.contract_address))) return false;
    const receipt=await provider.getTransactionReceipt(record.replay_tx);
    if (receipt?.status!==1 || !same(receipt.hash,record.replay_tx) || !same(receipt.to,address) ||
        receipt.blockNumber>height || !same(receipt.blockHash,record.replay_block_hash)) return false;
    const block=await provider.getBlock(receipt.blockNumber);
    if (!same(block.hash,receipt.blockHash) || String(block.timestamp)!==record.replay_timestamp) return false;
    const log=one(receipt.logs,l=>l.index===record.replay_log_index && same(l.address,address));
    const event=contract.interface.parseLog(log);
    if (event.args.evidenceId!==j.evidence_id || String(event.args.timestamp)!==record.replay_timestamp) return false;
    if (!custody) return event.name==="EvidenceRegistered" && same(event.args.sha256Hash,j.sha256_hash);
    const entry=await contract.getCustodyEvent(j.evidence_id,j.blockchain_event_index,{blockTag:height});
    return event.name==="CustodyEventRegistered" && event.args.action===j.action &&
        same(event.args.eventHash,"0x"+j.event_hash) && same(entry.eventHash,event.args.eventHash) &&
        entry.action===j.action && String(entry.timestamp)===record.replay_timestamp;
}
module.exports=verify;
