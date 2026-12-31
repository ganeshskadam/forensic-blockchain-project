import {screening} from "./screening.mjs";

const valid = value => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
const guidance = {
  audio:"Listen at the marked times and compare the original recording. Loops can repeat naturally.",
  video:"Compare the marked frames with neighbouring frames and the source recording.",
  image:"Inspect the marked regions at full resolution and compare an earlier copy.",
  office:"Compare tracked changes and declared dates with preserved versions.",
  pdf:"Check the original PDF, its signatures and earlier exports.",
  text:"Compare source logs or preserved versions to establish when the text changed."
};

export function conclusion(item,rows){
  const [latest,prior]=rows;
  if(!latest)return null;
  const rules=latest.expert_rules||{};
  const verdict=screening(latest);
  const findings=Array.isArray(rules.findings)?rules.findings.filter(Boolean):[];
  const has=code=>findings.some(f=>f.code===code);
  const metrics=rules.metrics||{};
  const digest=latest.analyzed_sha256;
  const invalid=!valid(item.sha256_hash);
  const missing=!valid(digest);
  const mismatch=!invalid&&!missing&&digest.toLowerCase()!==item.sha256_hash.toLowerCase();
  const hash=invalid?"Registration hash invalid or missing":missing?"No usable screening hash":
    mismatch?"Screening and registration hashes differ":"Saved screening hash matches registration";
  const partial=rules.coverage_status==="PARTIAL"||rules.status==="INCONCLUSIVE";
  const complete=rules.coverage_status==="CHECKS_COMPLETED"&&!partial;
  const review=verdict.review||findings.some(f=>f.review===true);
  const origin=has("GENERATION_C2PA_CREATED")?"Final manifest declares AI generation · unverified":
    has("GENERATION_C2PA_COMPONENT")?"Final manifest references AI material · unverified":
    rules.earlier_creation||rules.earlier_ai?"Earlier AI declaration · link to final file unverified":
    verdict.ai?"AI metadata present · unverified":"Undetermined";
  const observations=[];
  if(metrics["Continuous video frames"]!=null)observations.push(metrics["Continuous video frames"]+" consecutive frames inspected");
  if(metrics["Continuous audio seconds"]!=null)observations.push(metrics["Continuous audio seconds"]+" s of audio inspected");
  if(metrics["Similar moving blocks"])observations.push(metrics["Similar moving blocks"]+" similar six-frame matches");
  if(metrics["Still intervals"])observations.push(metrics["Still intervals"]+" near-static intervals in the continuous scan");
  if(metrics["Dark intervals"])observations.push(metrics["Dark intervals"]+" dark intervals");
  if(metrics["Exact repeated 400 ms blocks"])observations.push(metrics["Exact repeated 400 ms blocks"]+" matching audio blocks");
  if(metrics["Dated tracked changes"])observations.push(metrics["Dated tracked changes"]+" dated revision elements");
  const next=[];
  if(invalid||mismatch)next.push("Resolve the hash discrepancy before relying on this screening.");
  else if(missing)next.push("Run a new screening to record the analyzed hash.");
  if(verdict.mismatch)next.push("Check the detected format against the source export.");
  if(verdict.ai||has("GENERATION_C2PA_CREATED")||has("GENERATION_C2PA_COMPONENT"))
    next.push("Verify the source declaration and its connection to the file before attributing AI use.");
  if(partial)next.push("Check coverage limits for unexamined material.");
  if((review||observations.length)&&guidance[rules.category])next.push(guidance[rules.category]);
  if(!complete&&!partial&&!invalid&&!missing)next.push("Run current rules to obtain coverage details.");
  const comparable=prior&&valid(digest)&&valid(prior.analyzed_sha256)&&
    prior.analyzed_sha256.toLowerCase()===digest.toLowerCase();
  const comparison=!prior?null:!comparable?"Matching input hashes could not be established.":
    !latest.engine_version||!rules.version||latest.engine_version!==prior.engine_version||
    rules.version!==prior.expert_rules?.version?"Same saved hash. Engine or rule versions differ or are unknown.":
    "Same saved hash and screening versions.";
  return {hash,origin,observations,next,comparison,
    heading:invalid||mismatch?"Check evidence integrity":review?"Review required":
      missing||!complete||rules.status!=="NO_RULE_FLAGS"?"Limited screening record":"No review flags in selected checks",
    coverage:partial?"Partial":complete?"Selected checks completed":"Unknown",
    structural:[latest.risk??"Risk unavailable",latest.score==null?"Score unavailable":latest.score+"/100"].join(" · "),
    labels:verdict.items.map(x=>x.label)};
}
