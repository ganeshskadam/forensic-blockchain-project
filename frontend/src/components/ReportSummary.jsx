import {conclusion} from "./conclusion.mjs";
import {screening} from "./screening.mjs";
import "./RuleReport.css";

export default function ReportSummary({item,rows}){
  const summary=conclusion(item,rows);
  if(!summary)return null;
  const [latest,prior]=rows;
  return <section className="fcRulePanel" aria-label="Screening summary">
    <div className="fcRuleHeader"><b>{summary.heading}</b>
      <span>Latest #{latest.analysis_id} · {latest.engine_version||"Legacy"} · {latest.expert_rules?.version||"Rules unknown"}</span></div>
    <strong>{summary.labels.join(" · ")}</strong>
    <dl>
      <div><dt>Structural risk</dt><dd>{summary.structural}</dd></div>
      <div><dt>Media or document origin</dt><dd>{summary.origin}</dd></div>
      <div><dt>Coverage</dt><dd>{summary.coverage}</dd></div>
      <div><dt>Saved SHA-256 comparison</dt><dd>{summary.hash}</dd></div>
    </dl>
    <small>Structural scores do not measure AI use. Comparing saved hashes does not recheck the current file.</small>
    {!!summary.observations.length&&<p>{summary.observations.join(" · ")}</p>}
    {!!summary.next.length&&<div className="fcFinding"><b>Suggested checks</b>
      <ul>{summary.next.map(text=><li key={text}>{text}</li>)}</ul></div>}
    {prior&&<details><summary>Compare with #{prior.analysis_id}</summary>
      <p>Previous · {screening(prior).label} · Structural score {prior.score??"unknown"}</p>
      <p>{summary.comparison} A changed finding alone cannot establish a file change.</p>
    </details>}
  </section>;
}
