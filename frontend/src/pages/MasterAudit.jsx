import {auditView,kind,label} from "../components/auditEvents.mjs";
import ReviewSummary from "../components/ReviewSummary";
import {
  ShieldAlert,
  ShieldCheck,
  Activity,
  Clock3,
  User,
  Search,
  RefreshCw,
  X,
  Download,
} from "lucide-react";


import { useEffect, useState } from "react";

import {
  getMasterAudit,
  getEvidenceById,
  getEvidenceAudit,
  downloadEvidenceAuditReport,
} from "../api/evidence";

export default function MasterAudit() {
  const [view12,setView12]=useState("summary");
  const [auditTrail, setAuditTrail] = useState([]);
  const [loading, setLoading] = useState(true);
  const [category,choose]=useState(""),[page,jump]=useState(1),[failed,fail]=useState(false);
  const [search, setSearch] = useState("");
const [selectedAudit, setSelectedAudit] = useState(null);
const [auditDetails, setAuditDetails] = useState(null);
const [auditHistory, setAuditHistory] = useState([]);
const [detailsLoading, setDetailsLoading] = useState(false);
const [showReportPassword, setShowReportPassword] =
  useState(false);

const [reportPassword, setReportPassword] =
  useState("");

const [reportPasswordConfirm, setReportPasswordConfirm] =
  useState("");

const [reportDownloading, setReportDownloading] =
  useState(false);

const [reportError, setReportError] =
  useState("");

async function loadAudit() {
  try {
    setLoading(true);fail(false);

    const response = await getMasterAudit();

    setAuditTrail(
      response.data?.audit_trail || []
    );

  } catch (error) {
    console.error(
      "Unable to load master audit:",
      error
    );

    fail(true);setAuditTrail([]);

  } finally {
    setLoading(false);
  }
}
  useEffect(() => {
    loadAudit();
  }, []);

  async function openAuditDetails(log) {
    try {
      setDetailsLoading(true);
      setSelectedAudit(log);

      const [evidenceResponse, auditResponse] =
        await Promise.all([
          getEvidenceById(log.evidence_id),
          getEvidenceAudit(log.evidence_id),
        ]);

      setAuditDetails(
        evidenceResponse.data
      );

      setAuditHistory(
        auditResponse.data?.audit_trail || []
      );

    } catch (error) {
      console.error(
        "Unable to load audit details:",
        error
      );

      setAuditDetails(null);
      setAuditHistory([]);

    } finally {
      setDetailsLoading(false);
    }
  }

  const view=auditView(auditTrail,category,search,page);
  const pager=<div className="r5controls">
    <button disabled={view.current<=1} onClick={()=>jump(view.current-1)}>Previous</button>
    <span>Page {view.current} of {view.pages}</span>
    <button disabled={view.current>=view.pages} onClick={()=>jump(view.current+1)}>Next</button>
  </div>;

async function generateAuditReport() {
  if (!selectedAudit?.evidence_id) {
    return;
  }

  if (reportPassword.length < 8 || reportPassword.length > 256) {
    setReportError(
      "Password must contain 8 to 256 characters."
    );
    return;
  }

  if (
    reportPassword !==
    reportPasswordConfirm
  ) {
    setReportError(
      "Passwords do not match."
    );
    return;
  }

  try {
    setReportDownloading(true);
    setReportError("");

    const response =
      await downloadEvidenceAuditReport(
        selectedAudit.evidence_id,
        reportPassword
      );

    const blob =
      new Blob(
        [response.data],
        {
          type:
            "application/zip"
        }
      );

    const url =
      window.URL.createObjectURL(blob);

    const link =
      document.createElement("a");

    link.href = url;

    link.download =
      `forensic-audit-${selectedAudit.evidence_id}.zip`;

    document.body.appendChild(link);

    link.click();

    link.remove();

    window.URL.revokeObjectURL(url);

    setReportPassword("");
    setReportPasswordConfirm("");
    setShowReportPassword(false);

  } catch (error) {
    console.error(
      "Audit report download failed:",
      error
    );

    setReportError(
      "Unable to generate protected audit report."
    );

  } finally {
    setReportDownloading(false);
  }
}

  return (
    <main className="master-audit-page">

      <div className="master-audit-header">

        <div>
          <span className="master-audit-eyebrow">
            MASTER CONTROL
          </span>

          <h1>
            Audit & Security Console
          </h1>

          <p>
            Monitor evidence access, verification
            activity and forensic security events.
          </p>
        </div>

        <button
          className="primary-button"
          onClick={loadAudit}
          disabled={loading}
        >
          <RefreshCw size={16} />
          REFRESH AUDIT
        </button>

      </div>

      <div className="switch12" role="group" aria-label="Audit view">
        <button aria-pressed={view12==="summary"} onClick={()=>setView12("summary")}>Audit & recovery</button>
        <button aria-pressed={view12==="activity"} onClick={()=>setView12("activity")}>Security activity{!loading&&!failed?" · "+auditTrail.length:""}</button>
      </div>
      <div hidden={view12!=="summary"}><ReviewSummary/></div>
      <div hidden={view12!=="activity"}>
      <div className="master-audit-stats">

        <div className="audit-stat-card">
          <Activity size={20} />
          <span>TOTAL EVENTS</span>
          <strong>
            {failed?"—":auditTrail.length}
          </strong>
        </div>

        <div className="audit-stat-card">
          <ShieldCheck size={20} />
          <span>MATCH EVENTS</span>
          <strong>
            {failed?"—":view.success}
          </strong>
        </div>

        <div className="audit-stat-card danger">
          <ShieldAlert size={20} />
          <span>WARNING EVENTS</span>
          <strong>
            {failed?"—":view.warnings}
          </strong>
        </div>

      </div>

      <section className="panel master-audit-panel">

        <div className="master-audit-toolbar">

          <div>
            <strong>
              SECURITY ACTIVITY
            </strong>

<span>
  Access history ·{" "}
  {view.count} of {auditTrail.length} events
</span>
          </div>

          <div className="search-input">
            <Search size={16} />

<input
  type="text"
  value={search}
  onChange={(e) => {jump(1);setSearch(e.target.value)}}
  placeholder="Search evidence, user, action, IP or audit ID..."
  autoComplete="off"
/>
          </div>

        </div>

        {!loading&&!failed&&<>
          <p className="rc7note">History includes repeat checks. {view.warnings} warning events reference {view.distinct} distinct evidence IDs. Legacy warnings do not identify which check failed. Verify the current file before drawing conclusions.</p>
          <div className="r5controls">
            <select aria-label="Event type" value={category} onChange={e=>{choose(e.target.value);jump(1)}}>
              <option value="">All events</option>
              <option value="warning">Verification warnings</option><option value="match">Integrity matches</option>
              <option value="preview">Previews</option><option value="report">Reports</option><option value="other">Other activity</option>
            </select>
            <button onClick={()=>{choose("");setSearch("");jump(1)}}>Clear filters</button>
            {pager}
          </div>
        </>}
        {failed?<p role="alert">Access history unavailable. Refresh to retry.</p>:loading ? (

          <div className="audit-loading">
            Loading audit records...
          </div>

        ) : view.count === 0 ? (

          <div className="audit-loading">
            No audit records found.
          </div>

        ) : (

          <div className="master-audit-table">

            <div className="audit-table-header">
              <span>EVENT</span>
              <span>EVIDENCE</span>
              <span>USER</span>
              <span>IP ADDRESS</span>
              <span>TIME</span>
            </div>

            {view.records.map((log) => {

	const tampered =
	  kind(log.action)==="warning";

	const authentic =
	  ["verify:authentic","verify:integrity_match"].includes(log.action);
	
		const reportDownload =
		  log.action === "audit_report_download";

              return (

	
<div
className={`audit-table-row ${
  tampered
    ? "audit-row-tampered"
    : authentic
    ? "audit-row-authentic"
    : reportDownload
    ? "audit-row-download"
    : ""
}`}

  key={log.log_id}
  onClick={() => openAuditDetails(log)}
  role="button"
  tabIndex={0}
  onKeyDown={(e) => {
    if (e.key === "Enter") {
      openAuditDetails(log);
    }
  }}
>

                  <div className="audit-event">

{tampered ? (
  <ShieldAlert
    size={18}
    className="audit-icon-tampered"
  />
) : authentic ? (
  <ShieldCheck
    size={18}
    className="audit-icon-authentic"
  />
) : reportDownload ? (
  <Activity
    size={18}
    className="audit-icon-download"
  />
) : (
  <Activity
    size={18}
  />
)}                    

                    <div>
                     
<strong
  className={
    tampered
      ? "audit-text-tampered"
      : authentic
      ? "audit-text-authentic"
      : reportDownload
      ? "audit-text-download"
      : ""
  }
>
  {label(log.action)}
</strong>

                      <small>
                        Audit #{log.log_id}
                      </small>
                    </div>

                  </div>

                  <strong>
                    {log.evidence_id}
                  </strong>

                  <div className="audit-user">

                    <User size={15} />

                    <div>
                      <strong>
                        {log.full_name ||
                          "Unknown user"}
                      </strong>

                      <small>
                        {log.email ||
                          "Unknown email"}
                      </small>
                    </div>

                  </div>

                  <span>
                    {log.ip_address ||
                      "Not recorded"}
                  </span>

                  <div className="audit-time">

                    <Clock3 size={14} />

                    {new Date(
                      log.accessed_at
                    ).toLocaleString()}

                  </div>

                </div>
              );
            })}

          </div>

        )}

      </section>
</div>
{selectedAudit && (
  <div
    className="audit-detail-overlay"
    onClick={() => setSelectedAudit(null)}
  >
    <section
      className="audit-detail-panel"
      onClick={(e) => e.stopPropagation()}
    >

      <div className="audit-detail-header">

        <div>
          <span className="master-audit-eyebrow">
            FORENSIC AUDIT EVENT
          </span>

          <h2>
            {selectedAudit.evidence_id}
          </h2>

          <p>
            Audit #{selectedAudit.log_id}
          </p>
        </div>

<div className="audit-detail-actions">

  <button
    className="audit-download-button"
    onClick={() => {
      setReportError("");
      setReportPassword("");
      setReportPasswordConfirm("");
      setShowReportPassword(true);
    }}
  >
    <Download size={16} />
    DOWNLOAD PROTECTED REPORT
  </button>

  <button
    className="audit-detail-close"
    onClick={() =>
      setSelectedAudit(null)
    }
  >
    <X size={20} />
  </button>

</div>


      </div>

      {detailsLoading ? (

        <div className="audit-loading">
          Loading forensic details...
        </div>

      ) : (

        <>
          <div className="audit-detail-grid">

            <div>
              <span>EVENT</span>
              <strong>
                {selectedAudit.action}
              </strong>
            </div>

            <div>
              <span>USER</span>
              <strong>
                {selectedAudit.full_name ||
                  "Unknown user"}
              </strong>
            </div>

            <div>
              <span>EMAIL</span>
              <strong>
                {selectedAudit.email ||
                  "Unknown email"}
              </strong>
            </div>

            <div>
              <span>IP ADDRESS</span>
              <strong>
                {selectedAudit.ip_address ||
                  "Not recorded"}
              </strong>
            </div>

            <div>
              <span>TIME</span>
              <strong>
                {new Date(
                  selectedAudit.accessed_at
                ).toLocaleString()}
              </strong>
            </div>

            <div>
              <span>INTEGRITY RESULT</span>
              <strong>
                {label(selectedAudit.action)}
                </strong>
            </div>

          </div>

          {auditDetails && (
            <div className="audit-evidence-summary">

              <div className="audit-section-title">
                EVIDENCE INFORMATION
              </div>

              <div className="audit-evidence-grid">

                <div>
                  <span>EVIDENCE ID</span>
                  <strong>
                    {selectedAudit.evidence_id}
                  </strong>
                </div>

                <div>
                  <span>FILE</span>
                  <strong>
                    {auditDetails.file_name ||
                      auditDetails.filename ||
                      "Evidence file"}
                  </strong>
                </div>

                <div>
                  <span>SHA-256</span>
                  <strong className="audit-hash">
                    {auditDetails.sha256_hash ||
                      "Not available"}
                  </strong>
                </div>

              </div>

            </div>
          )}

          <div className="audit-history-section">

            <div className="audit-section-title">
              COMPLETE EVIDENCE AUDIT HISTORY
            </div>

            {auditHistory.length === 0 ? (

              <div className="audit-loading">
                No audit history found.
              </div>

            ) : (

              
<div className="audit-history-list">

  {auditHistory.map((entry) => {

    const actionClass =
      ({warning:"tampered",match:"authentic"})[kind(entry.action)]||"neutral";

    const isTampered =
      kind(entry.action)==="warning";

    const isAuthentic =
      ["verify:authentic","verify:integrity_match"].includes(entry.action);

    return (
      <div
        className={`audit-history-item ${actionClass}`}
        key={entry.log_id}
      >

        <div className="audit-history-event">

          {isTampered ? (
            <ShieldAlert size={17} />
          ) : isAuthentic ? (
            <ShieldCheck size={17} />
          ) : (
            <Activity size={17} />
          )}

          <div>
            <strong>
              {label(entry.action)}
            </strong>

            <small>
              Audit #{entry.log_id}
            </small>
          </div>

        </div>

        <div className="audit-history-user">

          <User size={15} />

          <div>
            <strong>
              {entry.full_name ||
                "Unknown user"}
            </strong>

            <small>
              {entry.email ||
                "Unknown email"}
            </small>
          </div>

        </div>

        <div className="audit-history-ip">
          {entry.ip_address ||
            "Not recorded"}
        </div>

        <div className="audit-history-time">

          <Clock3 size={14} />

          <span>
            {new Date(
              entry.accessed_at
            ).toLocaleString()}
          </span>

        </div>

      </div>
    );
  })}

</div>


            )}

          </div>
        </>
      )}

{showReportPassword && (
  <div
    className="report-password-overlay"
    onClick={() =>
      setShowReportPassword(false)
    }
  >
    <div
      className="report-password-modal"
      onClick={(e) =>
        e.stopPropagation()
      }
    >

      <div className="report-password-header">

        <div>
          <span className="master-audit-eyebrow">
            SECURE EXPORT
          </span>

          <h3>
            Protected Audit Report
          </h3>

          <p>
            Create an encrypted forensic audit
            report for{" "}
            <strong>
              {selectedAudit?.evidence_id}
            </strong>
          </p>
        </div>

        <button
          className="audit-detail-close"
          onClick={() =>
            setShowReportPassword(false)
          }
        >
          <X size={18} />
        </button>

      </div>

      <div className="report-security-warning">
        <ShieldCheck size={18} />

        <span>
          The downloaded report will require this
          password to open.
        </span>
      </div>

      <label>
        REPORT PASSWORD

        <input
          type="password"
          value={reportPassword}
          onChange={(e) =>
            setReportPassword(e.target.value)
          }
          placeholder="Minimum 8 characters"
          autoComplete="new-password"
        />
      </label>

      <label>
        CONFIRM PASSWORD

        <input
          type="password"
          value={reportPasswordConfirm}
          onChange={(e) =>
            setReportPasswordConfirm(
              e.target.value
            )
          }
          placeholder="Re-enter password"
          autoComplete="new-password"
        />
      </label>

      {reportError && (
        <div className="report-password-error">
          <ShieldAlert size={15} />
          {reportError}
        </div>
      )}

      <div className="report-password-actions">

        <button
          className="secondary-button"
          onClick={() => {
            setShowReportPassword(false);
            setReportPassword("");
            setReportPasswordConfirm("");
            setReportError("");
          }}
          disabled={reportDownloading}
        >
          CANCEL
        </button>

        <button
          className="primary-button"
          onClick={generateAuditReport}
          disabled={reportDownloading}
        >
          <Download size={16} />

          {reportDownloading
            ? "GENERATING..."
            : "GENERATE PROTECTED REPORT"}
        </button>

      </div>

    </div>
  </div>
)}

    </section>
  </div>
)}
    </main>
  );
}
