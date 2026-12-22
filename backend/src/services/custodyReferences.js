const {readFile} = require("node:fs/promises");
const path = require("node:path");
const tx = value => typeof value === "string" && /^0x[a-f0-9]{64}$/i.test(value);

module.exports = async function custodyReferences(rows, read = readFile) {
  let records;
  try {
    const manifest = JSON.parse(await read(path.resolve(__dirname,"../../../runtime/state/replay.json"),"utf8"));
    if (manifest.mode !== "LOCAL_REPLICA" || !Array.isArray(manifest.records)) return;
    records = manifest.records;
  } catch { return; }
  const index = new Map();
  for (const r of records) {
    if (r?.kind !== "custody") continue;
    const key = JSON.stringify([r.evidence_id,String(r.custody_id)]);
    index.set(key,index.has(key) ? null : r);
  }
  for (const row of rows) for (const event of row.custody) {
    const key = JSON.stringify([row.evidence_id,String(event.id)]);
    const record = index.get(key);
    if (!index.has(key)) event.reference = "unlisted";
    else if (record && tx(event.transaction) && tx(record.prior_tx) && tx(record.replay_tx) &&
             event.transaction.toLowerCase() === record.prior_tx.toLowerCase()) {
      event.reference = "historical";
      event.replicaTx = record.replay_tx;
    } else event.reference = "review";
  }
};
