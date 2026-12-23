import {Preview} from "./components/AccountTools";
import EvidenceName from "./components/EvidenceName";
import AdminSecurity from "./components/AdminSecurity";
import { ReviewDesk, UserForm } from "./components/ReviewDesk";
import AnalysisHistory from "./components/AnalysisHistory";
import ForensicDetails from "./components/ForensicDetails";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";

import { useEffect, useRef, useState } from "react";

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

import {Membership, AccessHistory} from "./components/Workspace";
import api from "./api/axiosClient";
import {filterRegistry,invalid,pending,overview,windowRows} from "./components/registry.mjs";
import {
  getPendingCustody,
  prepareCustodyRequest,
  clearPendingCustody,
} from "./utils/custodyRequest";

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
  const params=new URLSearchParams(useLocation().search);
  const [filters,setFilters]=useState({query:params.get("id")||"",caseId:params.get("case")||"",mode:params.get("mode")||"",ext:params.get("ext")||"",order:""});
  const [current,jump]=useState(1),[size,resize]=useState(12),[table,setTable]=useState(false);
  const [failure,setFailure]=useState("");
  function change(values){jump(1);setFilters({...filters,...values})}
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

  const results=filterRegistry(evidence,cases,filters);
  const {page,pages,items}=windowRows(results,current,size);
  const formats=overview(evidence).groups;
  const request=useRef(0);
  async function loadEvidence() {
    const seq=++request.current;
    setLoading(true);
    try {
      const [e,c]=await Promise.all([getEvidence(),getCases()]);
      if(seq!==request.current)return;
      if(!Array.isArray(e.data)||!Array.isArray(c.data))throw Error();
      setEvidence(e.data);setCases(c.data);setFailure("");
      setSelected(old=>old?e.data.find(x=>x.evidence_id===old.evidence_id)||null:null);
    } catch {
      if(seq!==request.current)return;
      setSelected(null);setEvidence([]);setCases([]);setFailure("Unable to load records. Refresh to retry.");
    } finally {if(seq===request.current)setLoading(false)}
  }
  useEffect(()=>{
    loadEvidence();
    window.addEventListener("focus",loadEvidence);
    return ()=>{request.current++;window.removeEventListener("focus",loadEvidence)};
  },[]);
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
          label="SCREENED" value={evidence.filter(e=>!pending(e)).length}/>
        <StatCard icon={Clock3} label="NO SCREENING RESULT" value={evidence.filter(pending).length}/>
        <StatCard icon={AlertTriangle} label="INVALID HASH FORMAT" value={evidence.filter(invalid).length}/>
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
                ? "EVIDENCE INTEGRITY VERIFIED"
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
              aria-label="Refresh evidence" onClick={loadEvidence}
            >
              <RefreshCw size={15} />
            </button>
          }
        />

        <div className="work-tools">
          <input type="search" aria-label="Search evidence" placeholder="Search ID, filename, case, SHA-256 or transaction" value={filters.query} onChange={e=>change({query:e.target.value})}/>
          <select aria-label="Filter case" value={filters.caseId} onChange={e=>change({caseId:e.target.value})}>
            <option value="">All cases</option>
            {cases.map(c=><option key={c.case_id} value={c.case_id}>{c.case_number} · {c.title}</option>)}
          </select>
          <select aria-label="Filter screening" value={filters.mode} onChange={e=>change({mode:e.target.value})}>
            <option value="">All records</option><option value="attention">Needs review</option><option value="pending">No screening result</option>
            <option value="screened">Screened</option><option value="invalid">Invalid hash format</option>
          </select>
          <select aria-label="Sort evidence" value={filters.order} onChange={e=>change({order:e.target.value})}>
            <option value="">Newest first</option><option value="old">Oldest first</option><option value="name">Filename A–Z</option>
          </select>
          <button className="ghost-button" onClick={()=>change({query:"",caseId:"",mode:"",order:"",ext:""})}>Clear filters</button>
        </div>
        {!loading&&!failure&&<div className="r5controls">
          <span role="status">{results.length} of {evidence.length} records match</span>
          <select aria-label="File extension" value={filters.ext} onChange={e=>change({ext:e.target.value})}>
            <option value="">All formats</option>
            {formats.map(([name,n])=><option key={name} value={name}>{name} ({n})</option>)}
          </select>
          <button aria-pressed={!table} onClick={()=>setTable(false)}>Grid</button>
          <button aria-pressed={table} onClick={()=>setTable(true)}>Table</button>
          <select aria-label="Records per page" value={size} onChange={e=>{resize(Number(e.target.value));jump(1)}}>
            {[12,24,48].map(n=><option key={n} value={n}>{n} per page</option>)}
          </select>
          <button disabled={page<=1} onClick={()=>jump(page-1)}>Previous</button>
          <span>{page} / {pages}</span>
          <button disabled={page>=pages} onClick={()=>jump(page+1)}>Next</button>
        </div>}
        {loading ? <Loading/> : failure ? <p role="alert">{failure}</p> : !results.length ?
          <EmptyState icon={FileSearch} title="NO MATCHING EVIDENCE" description="Clear filters or check your assigned cases."/> : table ? (
          <div className="r5table"><table><thead><tr>
            <th>Evidence ID</th><th>File</th><th>Case</th><th>Screening</th><th>SHA-256 format</th>
          </tr></thead><tbody>{items.map(item=><tr key={item.evidence_id}>
            <td><button onClick={()=>setSelected(item)}>{item.evidence_id} ↗</button></td>
            <td><EvidenceName name={item.file_name}/></td><td>#{item.case_id}</td>
            <td>{pending(item)?"Pending":String(item.ai_result).replaceAll("_"," ")}</td>
            <td style={{color:invalid(item)?"#ffbc89":"#9ee1cf"}}>{invalid(item)?"Invalid":"Valid format"}</td>
          </tr>)}</tbody></table></div>
        ) : (
          <div className="evidence-grid">

            {items.map(item => (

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

                  {invalid(item)?<strong className="work-warning">Invalid hash format</strong>:<StatusBadge status="registered" />}

                </div>

                <div className="evidence-id">
                  {item.evidence_id}
                </div>

                <h3>
                  <EvidenceName name={item.file_name} />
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

    <div className="compact-forensic-summary">
  <div className="forensic-metrics">

    <div className="forensic-metric">
      <span>RISK LEVEL</span>
      <strong>
        {item.ai_details?.risk_level || "Not available"}
      </strong>
    </div>

    <div className="forensic-metric">
      <span>RISK SCORE</span>
      <strong>
        {item.ai_details?.risk_score != null
          ? `${item.ai_details.risk_score}/100`
          : "Not available"}
      </strong>
    </div>

    <div className="forensic-metric">
      <span>DETECTED FILE TYPE</span>
      <strong>
        {item.ai_details?.forensic_analysis
          ?.advanced_metadata?.detected_file_type
          || "Not available"}
      </strong>
    </div>

    <div className="forensic-metric">
      <span>FILE TYPE CONSISTENCY</span>
      <strong>
        {item.ai_details?.forensic_analysis
          ?.metadata_assessment?.file_type_consistency
          || "Not inspected"}
      </strong>
    </div>

  </div>

  <button
    type="button"
    className="view-forensic-report-btn"
    onClick={(event) => {
      event.stopPropagation();
      setSelected(item);
    }}
  >
    View Full Forensic Report
  </button>
</div>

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

        {!loading&&pages>1&&<div className="r5controls">
          <button disabled={page<=1} onClick={()=>jump(page-1)}>Previous</button>
          Page {page} of {pages}
          <button disabled={page>=pages} onClick={()=>jump(page+1)}>Next</button>
        </div>}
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
            ? "EVIDENCE INTEGRITY VERIFIED"
            : "VERIFICATION FAILED"}
        </h2>

        <p>
          {verifyResult.status ||
            (
              verifyResult.integrity_verified
                ? "Evidence integrity verified — hash matches blockchain record."
                : "Evidence could not be verified."
            )}
        </p>

        {verifyResult.stored_hash&&<div className="r6hash">
          Registered SHA-256<code>{verifyResult.stored_hash}</code>
          Current SHA-256<code>{verifyResult.current_file_hash}</code>
          Local chain · {verifyResult.chain_match===true?"Confirmed":verifyResult.chain_match===false?"Not confirmed":"Skipped"}
        </div>}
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
          <EvidenceName name={selected.file_name} />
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

        {!invalid(selected)&&<Preview key={selected.evidence_id} id={selected.evidence_id}/> }
        <p role="note">Local replica · Historical receipts may belong to a previous chain.</p>
        <AnalysisHistory readOnly={invalid(selected)} key={selected.evidence_id} item={selected}
          refresh={async () => {
            const { data } = await getEvidence();
            setEvidence(data);
            setSelected(old => old?.evidence_id === selected.evidence_id
              ? data.find(row => row.evidence_id === old.evidence_id) || null : old);
          }} />
        <ForensicDetails evidence={selected} />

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

  const { user } = useAuth();

  const userId = user?.user_id ?? user?.id;

  const submissionLock = useRef(false);

  const [submitting, setSubmitting] =
    useState(false);

  const [pendingRequest, setPendingRequest] =
    useState(null);

  const [requestError, setRequestError] =
    useState("");

  const [recipient, setRecipient] =
    useState("");

  const [requestReady, setRequestReady] =
    useState(false);

  const [storageError, setStorageError] =
    useState(false);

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

  useEffect(() => {

    setRequestReady(false);
    setStorageError(false);
    setPendingRequest(null);
    setRequestError("");
    setHistory(null);
    setEvidenceId("");
    setAction("examined");
    setNotes("");
    setRecipient("");

    if (!userId) return;

    try {

      const saved = getPendingCustody(userId);

      if (saved) {

        setPendingRequest(saved);

        setEvidenceId(saved.evidence_id);

        setAction(saved.action);

        setNotes(saved.notes || "");

        setRecipient(
          saved.transferred_to == null
            ? ""
            : String(saved.transferred_to)
        );

        setRequestError(
          "An unresolved custody request was restored. Retry using the original request ID."
        );

      }

      setRequestReady(true);

    } catch (error) {

      setStorageError(true);

      setRequestError(error.message);

    }

  }, [userId]);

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

    if (
      submissionLock.current ||
      !requestReady ||
      storageError
    ) return;

    const id = evidenceId.trim();

    if (!userId || !id) {

      alert("Authenticated user and evidence ID required");

      return;

    }

    if (
      !pendingRequest &&
      history?.evidence_id !== id
    ) {

      alert("Load the selected evidence history first");

      return;

    }

    const recipientId =
      action === "transferred"
        ? Number(recipient)
        : null;

    if (
      action === "transferred" &&
      (
        !Number.isInteger(recipientId) ||
        recipientId <= 0 ||
        recipientId > 2147483647
      )
    ) {

      alert("Enter a valid recipient user ID");

      return;

    }

    if (
      notes.length > 10000 ||
      notes.includes(String.fromCharCode(0))
    ) {

      alert("Invalid custody notes");

      return;

    }

    submissionLock.current = true;

    setSubmitting(true);

    setRequestError("");

    let request = null;

    try {

      request = prepareCustodyRequest(
        userId,
        {
          evidence_id: id,
          action,
          notes,
          transferred_to: recipientId
        }
      );

      setPendingRequest(request);

      const response = await addCustodyEvent(
        request.evidence_id,
        {
          request_id: request.request_id,
          action: request.action,
          notes: request.notes,
          transferred_to: request.transferred_to
        }
      );

      if (
        ![200, 201].includes(response.status) ||
        response.data?.request_id !== request.request_id ||
        !response.data?.custody?.custody_id
      ) {

        throw new Error(
          "Unexpected custody confirmation. Original request preserved."
        );

      }

      clearPendingCustody(
        userId,
        request.request_id
      );

      setPendingRequest(null);

      setNotes("");

      setRecipient("");

      setRequestError("");

      await loadHistory();

      alert(
        response.data.idempotent_replay
          ? "CUSTODY REQUEST ALREADY COMPLETED"
          : "CUSTODY EVENT RECORDED SUCCESSFULLY"
      );

    } catch (error) {

      const status = error.response?.status;

      const data = error.response?.data;

      const message =
        data?.error ||
        error.message ||
        "Custody submission failed";

      if (
        request &&
        status === 400 &&
        [
          "Invalid custody action",
          "Invalid custody notes",
          "Invalid transferred_to user",
          "transferred_to is required",
          "Transferred-to user not found"
        ].includes(data?.error)
      ) {

        try {

          clearPendingCustody(
            userId,
            request.request_id
          );

          setPendingRequest(null);

        } catch (storageFailure) {

          setStorageError(true);

          setRequestError(storageFailure.message);

          return;

        }

        setRequestError(message);

      } else {

        setRequestError(
          message +
          (request
            ? " Original request preserved. Do not create another request for this operation."
            : "")
        );

      }

    } finally {

      submissionLock.current = false;

      setSubmitting(false);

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
              disabled={submitting || !!pendingRequest || storageError}
              onChange={(e) => {
                setEvidenceId(e.target.value);
                setHistory(null);
              }}
              placeholder="Enter evidence ID..."
            />
          </div>

          <button
            className="primary-button"
            onClick={loadHistory}
            disabled={submitting || loading}
          >
            LOAD HISTORY
          </button>

        </div>

      </section>

      {requestError && (
        <section className="panel" role="alert">
          <strong>CUSTODY REQUEST STATUS</strong>
          <p>{requestError}</p>
          {pendingRequest && (
            <code className="mono">
              {pendingRequest.request_id}
            </code>
          )}
        </section>
      )}

      {pendingRequest && !history && (
        <section className="panel">
          <p>
            Pending evidence: {pendingRequest.evidence_id}
          </p>
          <button
            type="button"
            className="primary-button"
            disabled={submitting || !requestReady || storageError}
            onClick={addEvent}
          >
            {submitting ? "PROCESSING..." : "RETRY ORIGINAL REQUEST"}
          </button>
        </section>
      )}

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
                        <Clock3 size={14} />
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
                  disabled={submitting || !!pendingRequest || storageError}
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

              {action === "transferred" && (
                <div>
                  <label>TRANSFER RECIPIENT USER ID</label>
                  <input
                    type="number"
                    min="1"
                    max="2147483647"
                    step="1"
                    required
                    value={recipient}
                    disabled={submitting || !!pendingRequest || storageError}
                    onChange={(e) =>
                      setRecipient(e.target.value)
                    }
                    placeholder="Enter recipient user ID"
                  />
                </div>
              )}

              <div className="wide">
                <label>NOTES</label>

                <input
                  value={notes}
                  maxLength={10000}
                  disabled={submitting || !!pendingRequest || storageError}
                  onChange={(e) =>
                    setNotes(e.target.value)
                  }
                  placeholder="Describe the custody event..."
                />
              </div>

              <button
                type="submit"
                className="primary-button"
                disabled={
                  submitting ||
                  loading ||
                  !requestReady ||
                  storageError
                }
              >
                {submitting
                  ? "PROCESSING..."
                  : pendingRequest
                    ? "RETRY ORIGINAL REQUEST"
                    : "RECORD EVENT"}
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
                ? "HASH MATCH"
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
              ? "HASH MATCH"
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
            RULE-BASED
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
  const [query,setQuery]=useState(""),[role,setRole]=useState(""),[state,setState]=useState("active");
  const [note,setNote]=useState(""),[busy,setBusy]=useState(false);
  async function revoke(u){
    if(!confirm("Sign out all sessions for "+u.email+"? The next request will require sign-in. Assignments stay in place."))return;
    setBusy(true);
    try{
      await api.post("/auth/users/"+u.user_id+"/sign-out",{version:u.session_version});
      setNote("Existing sessions revoked for "+u.email);
    }catch(e){setNote(e.response?.data?.error||"Unable to confirm sign-out. Check recent changes.")}
    finally{await loadUsers();setBusy(false)}
  }
  async function toggle(u){
    const active=Boolean(u.disabled_at);
    if(!confirm((active?"Restore sign-in for ":"Deactivate ")+u.email+(active?"? Assign cases separately.":"? This signs them out on their next request and removes all assignments. History is kept.")))return;
    setBusy(true);
    try{
      const {data}=await api.patch("/auth/users/"+u.user_id+"/access",{active,version:u.session_version});
      setNote(active?"Account restored. Assign cases separately.":"Account deactivated. Assignments removed: "+data.removed);
    }catch(e){setNote(e.response?.data?.error||"Unable to confirm change. Check account status.")}
    finally{await loadUsers();setBusy(false)}
  }
  const [creating, setCreating] = useState(false);
  const [security,setSecurity] = useState(false);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const filtered=users.filter(u=>(!role||role===u.role)&&(!state||Boolean(u.disabled_at)===(state==="inactive"))&&
    [u.full_name,u.email,u.user_id].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  async function loadUsers() {
    try {
      setLoading(true);

      const response =
        await getUsers();

      setUsers(response.data || []);
    } catch (err) {
      setNote("Could not load users. Refresh to retry.");setUsers([]);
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
        description="Manage accounts and system roles."
        action={<div style={{display:"flex",gap:12,flexWrap:"wrap"}}>
          <button className="ghost-button" aria-expanded={security}
            onClick={() => {setCreating(false); setSecurity(open => !open);}}>
            {security ? "Close security" : "Admin security"}
          </button>
          <button className="primary-button" aria-expanded={creating}
          onClick={() => {setSecurity(false); setCreating(open => !open);}}>
          {creating ? "Close form" : "+ Create user"}
        </button></div>}
      />
      {security && <AdminSecurity />}
      {creating && <UserForm reload={loadUsers} />}

      <div className="stats-grid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))"}}>
        <StatCard icon={Activity} label="FORENSIC ANALYSTS"
          value={users.filter(u => u.role === "forensic_analyst").length} />
        <StatCard icon={UsersRound} label="LEGAL STAFF"
          value={users.filter(u => u.role === "legal_staff").length} />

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
          label="INACTIVE" value={users.filter(u=>u.disabled_at).length}
        />

      </div>

      <AccessHistory key={users.filter(u=>u.disabled_at).length}/>
      <section className="panel">
        <div className="work-tools">
          <input type="search" aria-label="Find user" placeholder="Find name, email or user ID" value={query} onChange={e=>setQuery(e.target.value)}/>
          <select aria-label="Filter role" value={role} onChange={e=>setRole(e.target.value)}><option value="">All roles</option>
            {["admin","investigator","forensic_analyst","legal_staff"].map(r=><option key={r} value={r}>{r.replaceAll("_"," ")}</option>)}</select>
          <select aria-label="Account state" value={state} onChange={e=>setState(e.target.value)}>
            <option value="">All accounts</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
          <button className="ghost-button" onClick={()=>{setNote("");loadUsers()}}>Refresh</button>
        </div>
        <p role="status">{note}</p>

        <PanelHeader
          title={"ACCOUNTS · "+filtered.length}
          icon={UsersRound}
        />

        {loading ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title="NO USERS"
            description="Try another name, state or role."
          />
        ) : (
          <div className="table-wrap">

            <table>
              <thead>
                <tr>
                  <th>NAME</th>
                  <th>EMAIL</th>
                  <th>ROLE</th>
                  <th>CREATED</th><th>ACCESS</th>
                </tr>
              </thead>

              <tbody>
                {filtered.map(user => (
                  <tr key={user.user_id}>

                    <td>
                      <strong>
                        {user.full_name} · #{user.user_id}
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

                    <td>{user.role!=="admin"&&!user.disabled_at&&<button className="ghost-button" disabled={busy} onClick={()=>revoke(user)}>Sign out sessions</button>} {user.role==="admin"?"Protected":<button className={user.disabled_at?"ghost-button":"work-danger"} disabled={busy} onClick={()=>toggle(user)}>{user.disabled_at?"Restore":"Deactivate"}</button>}</td>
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

  const [error,setError]=useState("");
  useEffect(()=>{
    Promise.all([getCases(),getUsers()]).then(([c,u])=>{
      setCases(c.data);setUsers(u.data.filter(x=>x.role!=="admin"));
    }).catch(()=>setError("Could not load cases or users. Reload to retry."));
  },[]);
  return <PageShell>
    <PageHeader eyebrow="ADMINISTRATION" title="Case access" description="Grant or remove access for individual case members."/>
    <section className="panel rc-members">
      {error&&<p role="alert">{error}</p>}
      <label>Case
        <select aria-label="Choose case" value={caseId} onChange={e=>setCaseId(e.target.value)}>
          <option value="">Select a case</option>
          {cases.map(c=><option key={c.case_id} value={c.case_id}>{c.case_number} · {c.title}</option>)}
        </select>
      </label>
      {caseId&&<Membership key={caseId} caseId={caseId} users={users}/>}
    </section>
  </PageShell>;
}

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
  const { user, logoutUser } = useAuth();
  if (["forensic_analyst", "legal_staff"].includes(user?.role)) {
    return <ReviewDesk key={user.user_id} user={user} logout={logoutUser} />;
  }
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
          element={<ProtectedRoute adminOnly><UsersPage /></ProtectedRoute>}
        />

        <Route
          path="/assignments"
          element={<ProtectedRoute adminOnly><AssignmentsPage /></ProtectedRoute>}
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
