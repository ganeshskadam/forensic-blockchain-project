import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";

import { useEffect, useState } from "react";

import {
  AuthProvider,
  useAuth,
} from "./auth/AuthContext";

import ProtectedRoute from "./auth/ProtectedRoute";
import { login } from "./api/auth";
import Layout from "./components/Layout";
import Dashboard from "./pages/Dashboard";
import Cases from './pages/Cases';
import CaseDetails from './pages/CaseDetails';
import MasterAudit from "./pages/MasterAudit";

import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Database,
  FileCheck2,
  FileSearch,
  FolderOpen,
  Link2,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  UsersRound,
} from "lucide-react";

import {
  getCases,
  createCase,
} from "./api/cases";

import {
  getEvidence,
  uploadEvidence,
  verifyEvidence,
} from "./api/evidence";

import {
  getCustodyHistory,
  addCustodyEvent,
  verifyCustody,
} from "./api/custody";

import {
  getInvestigationReport,
} from "./api/investigation";

import {
  getUsers,
} from "./api/users";

import {
  assignCase,
  getCaseAssignments,
} from "./api/assignments";

import "./App.css";

/* =========================================================
   LOGIN
   ========================================================= */

function Login() {
  const navigate = useNavigate();
  const { loginUser } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();

    setError("");
    setLoading(true);

    try {
      const response = await login(email, password);

      loginUser(
        response.data.token,
        response.data.user
      );

      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(
        err.response?.data?.error ||
        err.response?.data?.message ||
        "Authentication failed"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-screen">
      <div className="login-container">

        <div className="login-brand">
          <div className="login-brand-mark">
            F
          </div>

          <div>
            <div className="login-brand-title">
              FORENSIC // CORE
            </div>

            <div className="login-brand-subtitle">
              EVIDENCE MANAGEMENT SYSTEM
            </div>
          </div>
        </div>

        <div className="login-terminal-label">
          <span className="terminal-cursor">
            &gt;_
          </span>

          SECURE AUTHENTICATION
        </div>

        <section className="login-card">

          <form onSubmit={handleSubmit}>

            <div className="login-field">
              <label>EMAIL</label>

              <input
                type="email"
                value={email}
                onChange={(e) =>
                  setEmail(e.target.value)
                }
                placeholder="investigator@agency.gov"
                required
              />
            </div>

            <div className="login-field">
              <label>PASSWORD</label>

              <input
                type="password"
                value={password}
                onChange={(e) =>
                  setPassword(e.target.value)
                }
                placeholder="••••••••"
                required
              />
            </div>

            {error && (
              <div className="error-box">
                <AlertTriangle size={15} />
                {error}
              </div>
            )}

            <button
              className="primary-button login-button"
              disabled={loading}
            >
              {loading
                ? "AUTHENTICATING..."
                : "AUTHENTICATE"}
            </button>

          </form>

        </section>

        <div className="login-status">
          <span>▣ JWT SESSION</span>
          <span>● ROLE VERIFIED</span>
        </div>

        <div className="system-ready">
          <span className="status-dot" />
          SYSTEM READY
        </div>

      </div>
    </main>
  );
}

/* =========================================================
   SHARED PAGE
   ========================================================= */

function PageHeader({
  eyebrow,
  title,
  description,
  action,
  icon: Icon = Activity,
}) {
  return (
    <div className="page-header">

      <div>
        <div className="eyebrow">
          <span className="status-dot" />
          {eyebrow}
        </div>

        <h1>{title}</h1>

        {description && (
          <p>{description}</p>
        )}
      </div>

      {action && (
        <div>
          {action}
        </div>
      )}

    </div>
  );
}

function EmptyState({
  icon: Icon = Database,
  title,
  description,
}) {
  return (
    <div className="empty-state">
      <Icon size={30} />
      <strong>{title}</strong>
      <span>{description}</span>
    </div>
  );
}

/* =========================================================
   CASES
   ========================================================= */

function CasesPage() {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const [form, setForm] = useState({
    case_number: "",
    title: "",
    description: "",
  });

  async function loadCases() {
    try {
      setLoading(true);
      const response = await getCases();
      setCases(response.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

useEffect(() => {
  loadCases();
}, []);

  async function handleCreate(event) {
    event.preventDefault();

    try {
      await createCase(form);

      setForm({
        case_number: "",
        title: "",
        description: "",
      });

      setShowCreate(false);
      loadCases();
    } catch (err) {
      alert(
        err.response?.data?.error ||
        "Unable to create case"
      );
    }
  }

  return (
    <PageShell>

      <PageHeader
        eyebrow="FORENSIC CORE"
        title="Case Registry"
        description="Create, monitor and investigate forensic cases."
        action={
          <button
            className="primary-button"
            onClick={() => setShowCreate(true)}
          >
            <Plus size={16} />
            NEW CASE
          </button>
        }
      />

      {showCreate && (
        <div className="modal-backdrop">
          <div className="modal-card">

            <div className="modal-title">
              <FolderOpen size={18} />
              CREATE CASE
            </div>

            <form onSubmit={handleCreate}>

              <label>CASE NUMBER</label>
              <input
                value={form.case_number}
                onChange={(e) =>
                  setForm({
                    ...form,
                    case_number: e.target.value,
                  })
                }
                placeholder="CASE-2026-001"
                required
              />

              <label>TITLE</label>
              <input
                value={form.title}
                onChange={(e) =>
                  setForm({
                    ...form,
                    title: e.target.value,
                  })
                }
                placeholder="Investigation title"
                required
              />

              <label>DESCRIPTION</label>
              <textarea
                value={form.description}
                onChange={(e) =>
                  setForm({
                    ...form,
                    description: e.target.value,
                  })
                }
                placeholder="Case description..."
              />

              <div className="modal-actions">
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() =>
                    setShowCreate(false)
                  }
                >
                  CANCEL
                </button>

                <button className="primary-button">
                  CREATE CASE
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      <div className="stats-grid">

        <StatCard
          icon={FolderOpen}
          label="TOTAL CASES"
          value={cases.length}
        />

        <StatCard
          icon={Activity}
          label="OPEN CASES"
          value={
            cases.filter(
              c => c.status === "open"
            ).length
          }
        />

        <StatCard
          icon={CheckCircle2}
          label="CLOSED"
          value={
            cases.filter(
              c => c.status === "closed"
            ).length
          }
        />

        <StatCard
          icon={LockKeyhole}
          label="ARCHIVED"
          value={
            cases.filter(
              c => c.status === "archived"
            ).length
          }
        />

      </div>

      <section className="panel">

        <PanelHeader
          title="CASE DATABASE"
          icon={Database}
        />

        {loading ? (
          <Loading />
        ) : cases.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title="NO CASES AVAILABLE"
            description="Create the first investigation case."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>CASE</th>
                  <th>TITLE</th>
                  <th>STATUS</th>
                  <th>CREATED</th>
                  <th />
                </tr>
              </thead>

              <tbody>
                {cases.map(c => (
                  <tr key={c.case_id}>
                    <td className="mono green">
                      {c.case_number}
                    </td>

                    <td>
                      <strong>{c.title}</strong>
                      <small>
                        {c.description || "No description"}
                      </small>
                    </td>

                    <td>
                      <StatusBadge
                        status={c.status}
                      />
                    </td>

                    <td className="muted">
                      {formatDate(c.created_at)}
                    </td>

                    <td>
                      <ChevronRight size={16} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
		
      </section>

      

    </PageShell>

  );
}

/* =========================================================
   EVIDENCE
   ========================================================= */

function EvidencePage() {
  const [evidence, setEvidence] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [verifyResult, setVerifyResult] = useState(null);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState(null);
  const [cases, setCases] = useState([]);
  const [showUpload, setShowUpload] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [uploadForm, setUploadForm] = useState({
    evidence_id: "",
    case_id: "",
    file: null,
  });

  async function loadEvidence() {
    try {
      setLoading(true);

      const response = await getEvidence();

      setEvidence(response.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }
  async function loadCases() {
  try {
    const response = await getCases();

    setCases(response.data || []);
  } catch (err) {
    console.error("Failed to load cases:", err);
  }
}

useEffect(() => {
  loadEvidence();
  loadCases();
}, []);

  async function handleUpload(event) {
    event.preventDefault();

    if (!uploadForm.file) {
      alert("Please select an evidence file.");
      return;
    }

    if (!uploadForm.evidence_id || !uploadForm.case_id) {
      alert("Evidence ID and Case are required.");
      return;
    }

    try {
      setUploading(true);

      const formData = new FormData();

      formData.append(
        "evidence_id",
        uploadForm.evidence_id
      );

      formData.append(
        "case_id",
        uploadForm.case_id
      );

      formData.append(
        "evidence",
        uploadForm.file
      );

      await uploadEvidence(formData);

      alert("Evidence uploaded successfully.");

      setUploadForm({
        evidence_id: "",
        case_id: "",
        file: null,
      });

      setShowUpload(false);

      await loadEvidence();

    } catch (err) {
      console.error("Evidence upload failed:", err);

      alert(
        err.response?.data?.error ||
        "Evidence upload failed."
      );

    } finally {
      setUploading(false);
    }
  }
  
async function handleVerify(id) {
  try {
    const response = await verifyEvidence(id);

    setVerifyResult(response.data);
    setSelectedEvidenceId(id);
    setShowVerifyModal(true);

  } catch (err) {
    const message =
      err.response?.data?.error ||
      "Verification failed";

    setVerifyResult({
      evidence_id: id,
      integrity_verified: false,
      verification_error: true,
      status: message,
    });

    setSelectedEvidenceId(id);
    setShowVerifyModal(true);
  }
}

  return (
    <PageShell>

     <PageHeader
  eyebrow="FORENSIC CORE"
  title="Evidence Registry"
  description="Evidence metadata, AI findings, cryptographic integrity and blockchain registration."
  action={
    <button
      className="primary-button"
      onClick={() => setShowUpload(true)}
    >
      <Upload size={16} />
      UPLOAD EVIDENCE
    </button>
  }
/>

      <div className="stats-grid">

        <StatCard
          icon={Database}
          label="REGISTERED EVIDENCE"
          value={evidence.length}
        />

        <StatCard
          icon={Brain}
          label="AI ENABLED"
          value="ACTIVE"
          text
        />

        <StatCard
          icon={Link2}
          label="BLOCKCHAIN"
          value="ONLINE"
          text
        />

        <StatCard
          icon={ShieldCheck}
          label="INTEGRITY"
          value="SHA-256"
          text
        />

      </div>

      {verifyResult && (
        <div
          className={
            "verification-banner " +
            (verifyResult.integrity_verified
              ? "success"
              : "danger")
          }
        >
          {verifyResult.integrity_verified
            ? <CheckCircle2 size={18} />
            : <AlertTriangle size={18} />}

          <div>
            <strong>
              {verifyResult.integrity_verified
                ? "EVIDENCE AUTHENTIC"
                : "INTEGRITY WARNING"}
            </strong>

            <span>
              {verifyResult.status}
            </span>
          </div>
        </div>
      )}

      <section className="panel">

        <PanelHeader
          title="REGISTERED EVIDENCE"
          icon={FileSearch}
          right={
            <button
              className="icon-button"
              onClick={loadEvidence}
            >
              <RefreshCw size={15} />
            </button>
          }
        />

        {loading ? (
          <Loading />
        ) : evidence.length === 0 ? (
          <EmptyState
            icon={FileSearch}
            title="NO EVIDENCE REGISTERED"
            description="Uploaded evidence will appear here."
          />
        ) : (
          <div className="evidence-grid">

            {evidence.map(item => (

		<div
		  className="evidence-card"
		  key={item.evidence_id}
		  onClick={() => setSelected(item)}
		  style={{ cursor: "pointer" }}
		>

                <div className="evidence-top">

                  <div className="file-icon">
                    <FileCheck2 size={19} />
                  </div>

                  <StatusBadge status="verified" />

                </div>

                <div className="evidence-id">
                  {item.evidence_id}
                </div>

                <h3>
                  {item.file_name}
                </h3>

                <div className="evidence-meta">
                  <span>
                    CASE {item.case_id}
                  </span>

                  <span>
                    {formatBytes(
                      item.file_size_bytes
                    )}
                  </span>
                </div>

                <div className="hash-box">
                  <span>SHA-256</span>
                  <code>
                    {item.sha256_hash}
                  </code>
                </div>

<div className="ai-box">
  <Brain size={18} />

  <div className="ai-content">
    <span className="ai-label">
      AI FORENSIC ANALYSIS
    </span>

    <strong className="ai-result">
      {item.ai_result || "PENDING"}
    </strong>

    {item.ai_confidence !== null &&
      item.ai_confidence !== undefined && (
        <div className="ai-confidence">
          CONFIDENCE
          <strong>
            {Number(item.ai_confidence).toFixed(0)}%
          </strong>
        </div>
      )}

    {item.ai_details && (
      <div className="ai-details">

        <div className="ai-detail-item">
          <span>RISK LEVEL</span>
          <strong>
            {item.ai_details.risk_level || "UNKNOWN"}
          </strong>
        </div>

        <div className="ai-detail-item">
          <span>RISK SCORE</span>
          <strong>
            {item.ai_details.risk_score ?? "N/A"}
          </strong>
        </div>

        {item.ai_model && (
          <div className="ai-detail-item ai-model">
            <span>MODEL</span>
            <strong>
              {item.ai_model}
            </strong>
          </div>
        )}

      </div>
    )}

    {item.ai_details?.forensic_analysis?.forensic_signals?.length > 0 && (
      <div className="ai-signals">
        <span>FORENSIC SIGNALS</span>

        {item.ai_details.forensic_analysis.forensic_signals.map(
          (signal, index) => (
            <div key={index}>
              ✓ {signal}
            </div>
          )
        )}
      </div>
    )}

    {item.ai_details?.reasons?.length > 0 && (
      <div className="ai-reasons">
        <span>ASSESSMENT REASONS</span>

        {item.ai_details.reasons.map(
          (reason, index) => (
            <div key={index}>
              • {reason}
            </div>
          )
        )}
      </div>
    )}

    {item.ai_details?.limitations?.length > 0 && (
      <div className="ai-limitations">
        <span>LIMITATIONS</span>

        {item.ai_details.limitations.map(
          (limitation, index) => (
            <div key={index}>
              {limitation}
            </div>
          )
        )}
      </div>
    )}

  </div>
</div>

<button
  className="outline-button full"
  onClick={(event) => {
    event.stopPropagation();
    handleVerify(item.evidence_id);
  }}
>
  <ShieldCheck size={15} />
  VERIFY INTEGRITY
</button>

              </div>
            ))}

          </div>
        )}

      </section>
      {showUpload && (
        <div className="modal-backdrop">
          <div className="modal-card">

            <div className="modal-title">
              <Upload size={18} />
              UPLOAD NEW EVIDENCE
            </div>

            <form onSubmit={handleUpload}>

              <label>EVIDENCE ID</label>

              <input
                value={uploadForm.evidence_id}
                onChange={(e) =>
                  setUploadForm({
                    ...uploadForm,
                    evidence_id: e.target.value,
                  })
                }
                placeholder="EVO-001"
                required
              />

              <label>CASE</label>

              <select
                value={uploadForm.case_id}
                onChange={(e) =>
                  setUploadForm({
                    ...uploadForm,
                    case_id: e.target.value,
                  })
                }
                required
              >
                <option value="">
                  SELECT CASE
                </option>

                {cases.map((item) => (
                  <option
                    key={item.case_id}
                    value={item.case_id}
                  >
                    {item.case_number}
                  </option>
                ))}
              </select>

              <label>EVIDENCE FILE</label>

              <input
                type="file"
                onChange={(e) =>
                  setUploadForm({
                    ...uploadForm,
                    file: e.target.files?.[0] || null,
                  })
                }
                required
              />

              <div className="modal-actions">

                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => {
                    setShowUpload(false);

                    setUploadForm({
                      evidence_id: "",
                      case_id: "",
                      file: null,
                    });
                  }}
                >
                  CANCEL
                </button>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={uploading}
                >
                  <Upload size={15} />

                  {uploading
                    ? "UPLOADING..."
                    : "UPLOAD EVIDENCE"}
                </button>

              </div>

            </form>

          </div>
        </div>
      )}

{showVerifyModal && verifyResult && (
  <div
    className="verification-modal-overlay"
    onClick={() => setShowVerifyModal(false)}
  >
    <div
      className={
        "verification-modal " +
        (verifyResult.integrity_verified
          ? "success"
          : "danger")
      }
      onClick={(event) =>
        event.stopPropagation()
      }
    >

      <div className="verification-modal-icon">
        {verifyResult.integrity_verified
          ? <CheckCircle2 size={32} />
          : <AlertTriangle size={32} />}
      </div>

      <div className="verification-modal-content">

        <span className="verification-modal-eyebrow">
          BLOCKCHAIN INTEGRITY CHECK
        </span>

        <h2>
          {verifyResult.integrity_verified
            ? "EVIDENCE AUTHENTIC"
            : "VERIFICATION FAILED"}
        </h2>

        <p>
          {verifyResult.status ||
            (
              verifyResult.integrity_verified
                ? "Evidence authentic — hash matches blockchain record."
                : "Evidence could not be verified."
            )}
        </p>

        <div className="verification-modal-status">
          <span>STATUS</span>

          <strong>
            {verifyResult.integrity_verified
              ? "HASH MATCH CONFIRMED"
              : "INTEGRITY CHECK FAILED"}
          </strong>
        </div>

        <button
          className="verification-modal-close"
          onClick={() =>
            setShowVerifyModal(false)
          }
        >
          CLOSE
        </button>

      </div>
    </div>
  </div>
)}
{selected && !showVerifyModal && (
  <div
    className="verification-modal-overlay"
    onClick={() => setSelected(null)}
  >
    <div
      className="verification-modal success"
      onClick={(event) => event.stopPropagation()}
    >

      <div className="verification-modal-icon">
        <FileSearch size={32} />
      </div>

      <div className="verification-modal-content">

        <span className="verification-modal-eyebrow">
          EVIDENCE DETAILS
        </span>

        <h2>
          {selected.evidence_id}
        </h2>

        <p>
          {selected.file_name}
        </p>

        <div className="verification-modal-status">
          <span>CASE</span>
          <strong>
            {selected.case_id}
          </strong>
        </div>

        <div className="verification-modal-status">
          <span>FILE SIZE</span>
          <strong>
            {formatBytes(selected.file_size_bytes)}
          </strong>
        </div>

        <div className="verification-modal-status">
          <span>SHA-256</span>
          <strong className="mono">
            {selected.sha256_hash}
          </strong>
        </div>

        <div className="verification-modal-status">
          <span>AI RESULT</span>
          <strong>
            {selected.ai_result || "PENDING"}
          </strong>
        </div>

        {selected.ai_confidence !== null &&
          selected.ai_confidence !== undefined && (
            <div className="verification-modal-status">
              <span>AI CONFIDENCE</span>
              <strong>
                {Number(selected.ai_confidence).toFixed(0)}%
              </strong>
            </div>
          )}

        {selected.ai_details && (
          <>
            <div className="verification-modal-status">
              <span>RISK LEVEL</span>
              <strong>
                {selected.ai_details.risk_level || "UNKNOWN"}
              </strong>
            </div>

            <div className="verification-modal-status">
              <span>RISK SCORE</span>
              <strong>
                {selected.ai_details.risk_score ?? "N/A"}
              </strong>
            </div>
          </>
        )}

        {selected.ai_model && (
          <div className="verification-modal-status">
            <span>MODEL</span>
            <strong>
              {selected.ai_model}
            </strong>
          </div>
        )}

        <div className="modal-actions">

          <button
            className="ghost-button"
            onClick={() => setSelected(null)}
          >
            CLOSE
          </button>

          <button
            className="primary-button"
		onClick={() => {
		  const evidenceId = selected.evidence_id;
		  setSelected(null);
 		  handleVerify(evidenceId);
   	  }}
          >
            <ShieldCheck size={15} />
            VERIFY INTEGRITY
          </button>

        </div>

      </div>
    </div>
  </div>
)}


    </PageShell>
  );
}

/* =========================================================
   CUSTODY
   ========================================================= */

function CustodyPage() {
  const [evidenceId, setEvidenceId] =
    useState("");

  const [history, setHistory] =
    useState(null);

  const [action, setAction] =
    useState("examined");

  const [notes, setNotes] =
    useState("");

  const [loading, setLoading] =
    useState(false);

  async function loadHistory() {
    if (!evidenceId.trim()) return;

    try {
      setLoading(true);

      const response =
        await getCustodyHistory(
          evidenceId.trim()
        );

      setHistory(response.data);
    } catch (err) {
      alert(
        err.response?.data?.error ||
        "Unable to load custody history"
      );
    } finally {
      setLoading(false);
    }
  }

  async function addEvent(event) {
    event.preventDefault();

    try {
      await addCustodyEvent(
        evidenceId.trim(),
        {
          action,
          notes,
        }
      );

      setNotes("");
      loadHistory();
    } catch (err) {
      alert(
        err.response?.data?.error ||
        "Unable to add custody event"
      );
    }
  }

  async function verifyChain() {
    try {
      const response =
        await verifyCustody(
          evidenceId.trim()
        );

      alert(
        response.data.custody_verified
          ? "CHAIN OF CUSTODY VERIFIED"
          : "CUSTODY INTEGRITY WARNING"
      );

      loadHistory();
    } catch (err) {
      alert(
        err.response?.data?.error ||
        "Verification failed"
      );
    }
  }

  return (
    <PageShell>

      <PageHeader
        eyebrow="FORENSIC CORE"
        title="Chain of Custody"
        description="Track every evidence movement and verify its blockchain history."
      />

      <section className="panel">

        <PanelHeader
          title="EVIDENCE TRACE"
          icon={Link2}
        />

        <div className="search-row">

          <div className="search-input">
            <Search size={16} />

            <input
              value={evidenceId}
              onChange={(e) =>
                setEvidenceId(e.target.value)
              }
              placeholder="Enter evidence ID..."
            />
          </div>

          <button
            className="primary-button"
            onClick={loadHistory}
          >
            LOAD HISTORY
          </button>

        </div>

      </section>

      {history && (
        <>
          <section className="panel">

            <PanelHeader
              title="CHAIN OF CUSTODY"
              icon={Activity}
              right={
                <button
                  className="outline-button"
                  onClick={verifyChain}
                >
                  <ShieldCheck size={15} />
                  VERIFY BLOCKCHAIN
                </button>
              }
            />

            {history.custody_history?.length === 0 ? (
              <EmptyState
                icon={Clock3}
                title="NO CUSTODY EVENTS"
                description="No custody events have been recorded."
              />
            ) : (
              <div className="timeline">

                {history.custody_history.map(
                  event => (
                    <div
                      className="timeline-item"
                      key={event.custody_id}
                    >

                      <div className="timeline-node">
                        <CheckCircle2 size={14} />
                      </div>

                      <div className="timeline-content">

                        <div className="timeline-head">
                          <strong>
                            {event.action}
                          </strong>

                          <span>
                            {formatDate(
                              event.performed_at
                            )}
                          </span>
                        </div>

                        <p>
                          Performed by{" "}
                          <b>
                            {event.performed_by_name ||
                              event.performed_by}
                          </b>
                        </p>

                        {event.notes && (
                          <small>
                            {event.notes}
                          </small>
                        )}

                        {event.blockchain_tx_hash && (
                          <code className="tx">
                            {event.blockchain_tx_hash}
                          </code>
                        )}

                      </div>

                    </div>
                  )
                )}

              </div>
            )}

          </section>

          <section className="panel">

            <PanelHeader
              title="RECORD CUSTODY EVENT"
              icon={Plus}
            />

            <form
              className="form-grid"
              onSubmit={addEvent}
            >

              <div>
                <label>ACTION</label>

                <select
                  value={action}
                  onChange={(e) =>
                    setAction(e.target.value)
                  }
                >
                  <option value="collected">
                    Collected
                  </option>

                  <option value="registered">
                    Registered
                  </option>

                  <option value="transferred">
                    Transferred
                  </option>

                  <option value="received">
                    Received
                  </option>

                  <option value="examined">
                    Examined
                  </option>

                  <option value="archived">
                    Archived
                  </option>
                </select>
              </div>

              <div className="wide">
                <label>NOTES</label>

                <input
                  value={notes}
                  onChange={(e) =>
                    setNotes(e.target.value)
                  }
                  placeholder="Describe the custody event..."
                />
              </div>

              <button className="primary-button">
                RECORD EVENT
              </button>

            </form>

          </section>
        </>
      )}

    </PageShell>
  );
}

/* =========================================================
   VERIFICATION
   ========================================================= */

function VerificationPage() {
  const [id, setId] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  async function verify() {
    if (!id.trim()) return;

    try {
      setLoading(true);

      const response =
        await verifyEvidence(
          id.trim()
        );

      setResult(response.data);
    } catch (err) {
      alert(
        err.response?.data?.error ||
        "Verification failed"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageShell>

      <PageHeader
        eyebrow="FORENSIC CORE"
        title="Blockchain Verification"
        description="Cryptographically verify evidence against its immutable blockchain record."
      />

      <section className="verification-hero">

        <div className="verification-icon">
          <ShieldCheck size={42} />
        </div>

        <div>
          <span>INTEGRITY ENGINE</span>
          <h2>
            Evidence Verification
          </h2>

          <p>
            Compare the current evidence
            file hash with the blockchain
            registration.
          </p>
        </div>

      </section>

      <section className="panel">

        <PanelHeader
          title="VERIFY EVIDENCE"
          icon={LockKeyhole}
        />

        <div className="search-row">

          <div className="search-input">
            <Search size={16} />

            <input
              value={id}
              onChange={(e) =>
                setId(e.target.value)
              }
              placeholder="Evidence ID"
            />
          </div>

          <button
            className="primary-button"
            onClick={verify}
            disabled={loading}
          >
            {loading
              ? "VERIFYING..."
              : "VERIFY NOW"}
          </button>

        </div>

      </section>

      {result && (
        <section
          className={
            "integrity-result " +
            (result.integrity_verified
              ? "authentic"
              : "tampered")
          }
        >

          <div className="result-icon">
            {result.integrity_verified
              ? <CheckCircle2 size={38} />
              : <AlertTriangle size={38} />}
          </div>

          <div>

            <span>VERIFICATION RESULT</span>

            <h2>
              {result.integrity_verified
                ? "AUTHENTIC"
                : "INTEGRITY WARNING"}
            </h2>

            <p>
              {result.status}
            </p>

          </div>

        </section>
      )}

      {result && (
        <section className="panel">

          <PanelHeader
            title="CRYPTOGRAPHIC COMPARISON"
            icon={Database}
          />

          <div className="hash-comparison">

            <HashRow
              label="DATABASE / REGISTERED HASH"
              value={result.stored_hash}
            />

            <HashRow
              label="CURRENT FILE HASH"
              value={result.current_file_hash}
            />

          </div>

        </section>
      )}

    </PageShell>
  );
}

/* =========================================================
   REPORTS
   ========================================================= */

function ReportsPage() {
  const [id, setId] = useState("");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);

  async function generateReport() {
    if (!id.trim()) return;

    try {
      setLoading(true);

      const response =
        await getInvestigationReport(
          id.trim()
        );

      setReport(response.data);
    } catch (err) {
      alert(
        err.response?.data?.error ||
        "Unable to generate report"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageShell>

      <PageHeader
        eyebrow="FORENSIC CORE"
        title="Investigation Reports"
        description="Unified evidence, AI, blockchain, custody and audit analysis."
      />

      <section className="panel">

        <PanelHeader
          title="GENERATE INVESTIGATION REPORT"
          icon={FileSearch}
        />

        <div className="search-row">

          <div className="search-input">
            <Search size={16} />

            <input
              value={id}
              onChange={(e) =>
                setId(e.target.value)
              }
              placeholder="Evidence ID"
            />
          </div>

          <button
            className="primary-button"
            onClick={generateReport}
            disabled={loading}
          >
            {loading
              ? "GENERATING..."
              : "GENERATE REPORT"}
          </button>

        </div>

      </section>

      {report && (
        <ReportView report={report} />
      )}

    </PageShell>
  );
}

function ReportView({ report }) {
  const integrity =
    report.integrity || {};

  return (
    <>

      <section
        className={
          "report-banner " +
          (integrity.overall_integrity
            ? "success"
            : "danger")
        }
      >

        {integrity.overall_integrity
          ? <CheckCircle2 size={30} />
          : <AlertTriangle size={30} />}

        <div>
          <span>OVERALL INTEGRITY</span>

          <strong>
            {integrity.overall_integrity
              ? "AUTHENTIC"
              : "WARNING"}
          </strong>

          <p>
            {integrity.status}
          </p>
        </div>

      </section>

      <div className="report-grid">

        <ReportMetric
          icon={ShieldCheck}
          title="EVIDENCE"
          value={
            integrity.evidence_integrity
              ? "VERIFIED"
              : "FAILED"
          }
        />

        <ReportMetric
          icon={FileCheck2}
          title="PHYSICAL FILE"
          value={
            integrity.physical_file_integrity
              ? "VERIFIED"
              : "FAILED"
          }
        />

        <ReportMetric
          icon={Link2}
          title="BLOCKCHAIN"
          value={
            report.blockchain
              ?.evidence_hash_matches
              ? "VERIFIED"
              : "FAILED"
          }
        />

        <ReportMetric
          icon={Activity}
          title="CUSTODY"
          value={
            integrity.custody_integrity
              ? "VERIFIED"
              : "FAILED"
          }
        />

      </div>

      <section className="panel">

        <PanelHeader
          title="EVIDENCE INTELLIGENCE"
          icon={Brain}
        />

        <div className="report-details">

          <Detail
            label="EVIDENCE ID"
            value={report.evidence?.evidence_id}
          />

          <Detail
            label="CASE"
            value={report.evidence?.case_id}
          />

          <Detail
            label="FILE"
            value={report.evidence?.file_name}
          />

          <Detail
            label="FILE TYPE"
            value={report.evidence?.file_type}
          />

          <Detail
            label="SHA-256"
            value={report.evidence?.sha256_hash}
            mono
          />

          <Detail
            label="BLOCKCHAIN TX"
            value={
              report.blockchain
                ?.registration_transaction
            }
            mono
          />

        </div>

      </section>

      <section className="panel">

        <PanelHeader
          title="AI / FORENSIC INTELLIGENCE"
          icon={Brain}
        />

        <div className="ai-report">

          <div className="ai-report-icon">
            <Brain size={26} />
          </div>

          <div>
            <strong>
              AI ANALYSIS LAYER
            </strong>

            <p>
              AI analysis is integrated into
              the evidence intelligence pipeline.
              Results and confidence can be
              associated with registered evidence.
            </p>
          </div>

          <div className="ai-state">
            ACTIVE
          </div>

        </div>

      </section>

      <section className="panel">

        <PanelHeader
          title="CHAIN OF CUSTODY"
          icon={Activity}
        />

        <div className="mini-stats">

          <div>
            <span>DATABASE EVENTS</span>
            <strong>
              {report.custody
                ?.database_event_count ?? 0}
            </strong>
          </div>

          <div>
            <span>BLOCKCHAIN EVENTS</span>
            <strong>
              {report.custody
                ?.blockchain_event_count ?? 0}
            </strong>
          </div>

          <div>
            <span>STATUS</span>
            <strong>
              {report.custody
                ?.custody_verified
                ? "VERIFIED"
                : "WARNING"}
            </strong>
          </div>

        </div>

      </section>

    </>
  );
}

/* =========================================================
   USERS
   ========================================================= */

function UsersPage() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  async function loadUsers() {
    try {
      setLoading(true);

      const response =
        await getUsers();

      setUsers(response.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  return (
    <PageShell>

      <PageHeader
        eyebrow="FORENSIC CORE"
        title="User Management"
        description="Authorized investigators and system roles."
      />

      <div className="stats-grid">

        <StatCard
          icon={UsersRound}
          label="TOTAL USERS"
          value={users.length}
        />

        <StatCard
          icon={ShieldCheck}
          label="INVESTIGATORS"
          value={
            users.filter(
              u => u.role === "investigator"
            ).length
          }
        />

        <StatCard
          icon={LockKeyhole}
          label="ADMINS"
          value={
            users.filter(
              u => u.role === "admin"
            ).length
          }
        />

        <StatCard
          icon={Activity}
          label="SYSTEM"
          value="ACTIVE"
          text
        />

      </div>

      <section className="panel">

        <PanelHeader
          title="AUTHORIZED USERS"
          icon={UsersRound}
        />

        {loading ? (
          <Loading />
        ) : users.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title="NO USERS"
            description="No users are currently available."
          />
        ) : (
          <div className="table-wrap">

            <table>
              <thead>
                <tr>
                  <th>NAME</th>
                  <th>EMAIL</th>
                  <th>ROLE</th>
                  <th>CREATED</th>
                </tr>
              </thead>

              <tbody>
                {users.map(user => (
                  <tr key={user.user_id}>

                    <td>
                      <strong>
                        {user.full_name}
                      </strong>
                    </td>

                    <td className="muted">
                      {user.email}
                    </td>

                    <td>
                      <StatusBadge
                        status={user.role}
                      />
                    </td>

                    <td className="muted">
                      {formatDate(
                        user.created_at
                      )}
                    </td>

                  </tr>
                ))}
              </tbody>
            </table>

          </div>
        )}

      </section>

    </PageShell>
  );
}

/* =========================================================
   ASSIGNMENTS
   ========================================================= */

function AssignmentsPage() {
  const [cases, setCases] = useState([]);
  const [users, setUsers] = useState([]);

  const [caseId, setCaseId] =
    useState("");

  const [userId, setUserId] =
    useState("");

  const [assignments, setAssignments] =
    useState([]);

  async function load() {
    try {
      const [casesRes, usersRes] =
        await Promise.all([
          getCases(),
          getUsers(),
        ]);

      setCases(casesRes.data || []);

      setUsers(
        (usersRes.data || []).filter(
          user =>
            user.role === "investigator"
        )
      );
    } catch (err) {
      console.error(err);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function loadAssignments(id) {
    if (!id) return;

    try {
      const response =
        await getCaseAssignments(id);

      setAssignments(
        response.data?.assignments || []
      );
    } catch (err) {
      console.error(err);
    }
  }

  async function handleAssign(event) {
    event.preventDefault();

    if (!caseId || !userId) return;

    try {
await assignCase(
  caseId,
  Number(userId)
);
      await loadAssignments(caseId);

      alert("CASE ASSIGNED");
    } catch (err) {
      alert(
        err.response?.data?.error ||
        "Assignment failed"
      );
    }
  }

  return (
    <PageShell>

      <PageHeader
        eyebrow="FORENSIC CORE"
        title="Case Assignments"
        description="Assign investigations to authorized investigators."
      />

      <section className="panel">

        <PanelHeader
          title="ASSIGN INVESTIGATOR"
          icon={UsersRound}
        />

        <form
          className="form-grid"
          onSubmit={handleAssign}
        >

          <div>
            <label>CASE</label>

            <select
              value={caseId}
              onChange={(e) => {
                setCaseId(e.target.value);
                loadAssignments(
                  e.target.value
                );
              }}
              required
            >
              <option value="">
                Select case
              </option>

              {cases.map(c => (
                <option
                  key={c.case_id}
                  value={c.case_id}
                >
                  {c.case_number} — {c.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label>INVESTIGATOR</label>

            <select
              value={userId}
              onChange={(e) =>
                setUserId(e.target.value)
              }
              required
            >
              <option value="">
                Select investigator
              </option>

              {users.map(user => (
                <option
                  key={user.user_id}
                  value={user.user_id}
                >
                  {user.full_name}
                </option>
              ))}
            </select>
          </div>

          <button className="primary-button">
            ASSIGN CASE
          </button>

        </form>

      </section>

      {caseId && (
        <section className="panel">

          <PanelHeader
            title="CURRENT ASSIGNMENTS"
            icon={Activity}
          />

          {assignments.length === 0 ? (
            <EmptyState
              icon={UsersRound}
              title="NO ASSIGNMENTS"
              description="This case has no assigned investigators."
            />
          ) : (
            <div className="assignment-list">

              {assignments.map(item => (
                <div
                  className="assignment-item"
                  key={item.assignment_id}
                >
                  <div className="avatar">
                    {item.full_name
                      ?.charAt(0)
                      .toUpperCase()}
                  </div>

                  <div>
                    <strong>
                      {item.full_name}
                    </strong>

                    <span>
                      {item.email}
                    </span>
                  </div>

                  <StatusBadge
                    status="assigned"
                  />
                </div>
              ))}

            </div>
          )}

        </section>
      )}

    </PageShell>
  );
}

/* =========================================================
   PAGE SHELL
   ========================================================= */

function PageShell({ children }) {
  return (
    <main className="content-page">
      {children}
    </main>
  );
}

/* =========================================================
   COMPONENTS
   ========================================================= */

function StatCard({
  icon: Icon,
  label,
  value,
  text,
}) {
  return (
    <div className="stat-card">

      <div className="stat-icon">
        <Icon size={19} />
      </div>

      <div>
        <span>{label}</span>

        <strong
          className={
            text
              ? "stat-text"
              : ""
          }
        >
          {value}
        </strong>
      </div>

    </div>
  );
}

function PanelHeader({
  title,
  icon: Icon,
  right,
}) {
  return (
    <div className="panel-header">

      <div>
        <Icon size={16} />
        <span>{title}</span>
      </div>

      {right}

    </div>
  );
}

function StatusBadge({ status }) {
  const value =
    String(status || "")
      .replaceAll("_", " ")
      .toUpperCase();

  return (
    <span
      className={
        "status-badge " +
        String(status)
          .toLowerCase()
          .replaceAll("_", "-")
      }
    >
      <span />
      {value}
    </span>
  );
}

function HashRow({ label, value }) {
  return (
    <div className="hash-row">

      <span>{label}</span>

      <code>
        {value || "NOT AVAILABLE"}
      </code>

    </div>
  );
}

function ReportMetric({
  icon: Icon,
  title,
  value,
}) {
  return (
    <div className="report-metric">

      <Icon size={19} />

      <span>{title}</span>

      <strong>{value}</strong>

    </div>
  );
}

function Detail({
  label,
  value,
  mono,
}) {
  return (
    <div className="detail">

      <span>{label}</span>

      <strong
        className={
          mono ? "mono" : ""
        }
      >
        {value || "—"}
      </strong>

    </div>
  );
}

function Loading() {
  return (
    <div className="loading">
      <RefreshCw
        size={18}
        className="spin"
      />
      LOADING FORENSIC DATA...
    </div>
  );
}

function formatDate(value) {
  if (!value) return "—";

  return new Date(value)
    .toLocaleString();
}

function formatBytes(bytes) {
  if (!bytes) return "—";

  const units = [
    "B",
    "KB",
    "MB",
    "GB",
  ];

  let size = Number(bytes);
  let index = 0;

  while (
    size >= 1024 &&
    index < units.length - 1
  ) {
    size /= 1024;
    index++;
  }

  return (
    size.toFixed(
      index === 0 ? 0 : 1
    ) +
    " " +
    units[index]
  );
}

/* =========================================================
   ROUTES
   ========================================================= */

function AppRoutes() {
  return (
    <Routes>

      <Route
        path="/login"
        element={<Login />}
      />

      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >

        <Route
          path="/dashboard"
          element={<Dashboard />}
        />

        <Route
          path="/cases"
          element={<Cases />}
        />
	<Route
  	  path="/cases/:id"
 	  element={<CaseDetails />}
	/>
        <Route
          path="/evidence"
          element={<EvidencePage />}
        />

        <Route
          path="/custody"
          element={<CustodyPage />}
        />

        <Route
          path="/verification"
          element={<VerificationPage />}
        />

        <Route
          path="/reports"
          element={<ReportsPage />}
        />

        <Route
          path="/users"
          element={<UsersPage />}
        />

        <Route
          path="/assignments"
          element={<AssignmentsPage />}
        />

	<Route
	  path="/audit"
	  element={
	    <ProtectedRoute adminOnly>
	      <MasterAudit />
	    </ProtectedRoute>
	  }
	/>

      </Route>

      <Route
        path="*"
        element={
          <Navigate
            to="/dashboard"
            replace
          />
        }
      />

    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
