import {screening,versionInfo} from "./screening.mjs";
import "./RuleReport.css";

export function Verdict({row}){
  const result=screening(row),version=versionInfo(row);
  return <span className="fcVerdict">
    {result.items.map(({label,tone})=><span key={label} className={"fcVerdictTag "+tone}>{label}</span>)}
    {version.label&&<span className="fcVersion">{version.label}{version.older?" · Earlier screening":""}</span>}
    {result.review&&<small>Review required</small>}
  </span>;
}

export default function RuleReport({rules,compact=false}){
  if(!rules||!rules.status)return null;
  const findings=Array.isArray(rules.findings)?rules.findings:[];
  const metrics=Object.entries(rules.metrics||{});
  const origin=rules.origin==="AI_GENERATION_METADATA_FOUND";
  return <section className="fcRulePanel" aria-label="Rule-based evidence screening">
    <div className="fcRuleHeader"><b>Forensic rules · {String(rules.extension).toUpperCase()}</b>
      <span>{rules.version} · {rules.coverage_status==="PARTIAL"?"Partial coverage":"Selected checks completed"}</span></div>
    <Verdict row={{expert_rules:rules}}/>
    {findings.some(f=>f.code==="REPEATED_AUDIO")&&<p>Matching audio can occur in loops or repeated tones. Block counts are matches, not a count of edits. Listen at the paired times before drawing conclusions.</p>}
    {rules.earlier_ai&&<p>Earlier AI declarations · {rules.metrics?.["Earlier AI declarations"]??"Present"} · Relationship to the final file unverified</p>}
    {Array.isArray(rules.manifest_history)&&<details open={!compact}>
      <summary>Content credentials · {rules.manifest_history.length} {rules.manifest_history.length===1?"manifest":"manifests"} · Unverified</summary>
      <p>Listed in file order. Signatures and links between records have not been verified.</p>
      {rules.manifest_history.map((row,i)=><div key={i} className="fcFinding">
        <b>Manifest {row.index}{i===rules.manifest_history.length-1?" · Final box":""}</b>
        <div>{row.actions.join(" → ")||"Actions unavailable"}</div>
        {row.parents>0&&<small>Parent references · {row.parents}</small>}
      </div>)}
    </details>}
    <p>{origin?"Metadata references a generation tool, workflow or AI source declaration. Verify it against source records. Metadata can be copied, changed or removed.":rules.earlier_ai?"Final file origin remains undetermined. Review the earlier declarations below.":"Origin undetermined. These checks cannot rule out AI generation or editing."}</p>
    {["office","pdf","text"].includes(rules.category)&&<details open={!compact}>
      <summary>Document history · unverified</summary>
      {metrics.filter(([key])=>/^(Declared |Stored copy|Modification minus|Earliest tracked|Latest tracked|Dated tracked|PDF startxref|ISO timestamps)/.test(key)).map(([key,value])=><div key={key}>{key} · {String(value)}</div>)}
      {rules.category==="text"&&<p>Dates written in the text describe entries. To determine when the file changed, compare saved versions or source logs.</p>}
      {!!rules.revision_examples?.length&&Array.isArray(rules.revision_examples)&&<>
        <p>First 12 dated revision elements at most, in document order · UTC</p>
        {rules.revision_examples.map(([kind,time],i)=><div key={i}>{kind} · {time}</div>)}
      </>}
      <p>Dates and revision numbers can change during export. They cannot establish who made a change.</p>
    </details>}
    {Array.isArray(rules.review_points)&&rules.review_points.length>0&&<details open={!compact} className="fcLocations">
      <summary>Where to inspect · {rules.review_points.length}</summary>
      <p>{rules.category==="image"?"Coordinates start at the top left of the resized screening image. See Coverage for the dimensions. Texture differences can come from ordinary detail, text, lighting or focus.":rules.category==="video"?"Track frames start at 1 from the beginning. Window frames restart at 1 in each sample. Times are approximate.":rules.category==="audio"?"Audio times are approximate.":"Line numbers start at 1 in the decoded text."}</p>
      {rules.review_points.map((point,i)=><div className="fcFinding" key={i}><b>{point.where}</b><div>{point.detail}</div></div>)}
    </details>}
    {findings.map(f=><div key={f.code} className={"fcFinding"+(f.review?" fcReview":"")}>
      <b>{f.review?"Review":"Observation"} · {String(f.code).replaceAll("_"," ").toLowerCase()}</b>
      <div>{f.description}</div>
    </div>)}
    <details open={!compact}>
      <summary>Measurements · {metrics.length}</summary>
      <dl>{metrics.map(([name,v])=><div key={name}><dt>{name}</dt><dd>{typeof v==="boolean"?(v?"Present":"Absent"):String(v)}</dd></div>)}</dl>
    </details>
    <details open={!compact&&rules.coverage_status==="PARTIAL"}>
      <summary>Coverage and limitations</summary>
      <ul>{[...(rules.coverage||[]),...(rules.limitations||[])].map((line,i)=><li key={i}>{line}</li>)}</ul>
    </details>
    <small>Risk scores summarize separate structural and metadata checks. A matching SHA-256 hash confirms unchanged bytes since registration.</small>
  </section>;
}
