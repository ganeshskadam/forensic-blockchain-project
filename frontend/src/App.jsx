import {screening} from "./components/screening.mjs";
import Picker12,{FileBadge} from "./components/Picker12";
import {caseChoices} from "./components/workspace12.mjs";
import {Verdict} from "./components/RuleReport";
import SecurityOverview from "./components/SecurityOverview";
import Directory from "./components/Directory";
import EmployeeRegistry from "./components/EmployeeRegistry";
import {Preview} from "./components/AccountTools";
import EvidenceName from "./components/EvidenceName";
import AdminSecurity from "./components/AdminSecurity";
import { ReviewDesk, UserForm } from "./components/ReviewDesk";
import {Jump13,Checks13} from "./components/Inspect13";
import {buckets} from "./components/inspect13.mjs";
import Batch121 from "./components/Batch121";
import AnalysisHistory from "./components/AnalysisHistory";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";

import { lazy, Suspense, useEffect, useRef, useState } from "react";
const ForensicDetails = lazy(() => import("./components/ForensicDetails"));

import {
  AuthProvider,
  useAuth,
} from "./auth/AuthContext";

import ProtectedRoute from "./auth/ProtectedRoute";
import Login from "./pages/Access";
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
        eyebrow="ForensiChain"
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
  const {user:operator}=useAuth();
  const [batchRevision,bumpBatch]=useState(0);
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
  eyebrow="ForensiChain"
  title="Evidence Registry"
  description="Review screening findings and verify registered files."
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

      {operator?.role==="admin" && <Batch121 refresh={()=>{bumpBatch(n=>n+1);loadEvidence()}} />}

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
            <option value="">All records</option>{buckets.map(([key,label])=><option key={key} value={key}>Coverage · {label}</option>)}<option value="attention">Needs review</option><option value="pending">No screening result</option>
            <option value="screened">Screened</option><option value="older">Legacy or before 2.4</option><option value="videoReview">Video findings</option><option value="audioReview">Audio findings</option><option value="geometry">Geometric matches</option><option value="allAI">All AI indicators</option><option value="imageReview">Image regions to inspect</option><option value="edits">Possible edits</option><option value="mismatch">Format mismatch</option><option value="generation">AI generation metadata</option><option value="earlierAI">Earlier AI declarations</option><option value="rules">Rule review or incomplete</option><option value="invalid">Invalid hash format</option>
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
            <th>Evidence ID</th><th>File</th><th>Case</th><th>Screening</th><th>SHA-256 format</th><th>Type</th><th>Size</th>
          </tr></thead><tbody>{items.map(item=><tr key={item.evidence_id}>
            <td><button onClick={()=>setSelected(item)}>{item.evidence_id} ↗</button></td>
            <td><EvidenceName name={item.file_name}/></td><td>#{item.case_id}</td>
            <td><Verdict row={item}/></td>
            <td style={{color:invalid(item)?"#ffbc89":"#9ee1cf"}}>{invalid(item)?"Invalid":"Valid format"}</td><td><FileBadge row={item}/></td><td>{Number.isFinite(Number(item.file_size_bytes))?Number(item.file_size_bytes).toLocaleString()+" B":"—"}</td>
          </tr>)}</tbody></table></div>
        ) : (
          <div className="evidence-grid">

            {items.map(item => (

		<div
		  className="evidence-card" data-alert13={invalid(item)?"invalid":screening(item).review?"review":"plain"}
          tabIndex={0}
          aria-label={"Open evidence "+item.evidence_id}
          onKeyDown={e=>{if(e.target===e.currentTarget && e.key==="Enter")setSelected(item)}}
		  key={item.evidence_id}
		  onClick={() => setSelected(item)}
		  style={{ cursor: "pointer" }}
		>

                <div className="evidence-top">

                  <FileBadge row={item}/>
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

                <div className="screen12">
                  <Verdict row={item}/>
                  <div className="score12">Structural risk <b>{item.ai_details?.risk_level || "Unknown"}</b>
                    {item.ai_details?.risk_score!=null&&<span>{item.ai_details.risk_score}/100</span>}
                  </div>
                </div>
                <details className="digest12" onClick={e=>e.stopPropagation()}>
                  <summary>Hash and format</summary>
                  <small>SHA-256</small><code>{item.sha256_hash||"Unavailable"}</code>
                  <small>Detected type · {item.ai_details?.forensic_analysis?.advanced_metadata?.detected_file_type||"Unknown"}</small>
                  <small>Consistency · {item.ai_details?.forensic_analysis?.metadata_assessment?.file_type_consistency||"Not inspected"}</small>
                </details>
                <div className="actions12">
                  <button type="button" onClick={e=>{e.stopPropagation();setSelected(item)}}>Full report</button>
                  <button type="button" onClick={e=>{e.stopPropagation();handleVerify(item.evidence_id)}}>
                    <ShieldCheck size={16}/> Verify integrity
                  </button>
                </div>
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
          <span>SCREENING FINDINGS</span>
          <Verdict row={selected}/>
        </div>

        <Jump13 id={selected.evidence_id}/>
        <p role="note">Local replica · Historical receipts may belong to a previous chain.</p>
        <AnalysisHistory readOnly={invalid(selected)} key={JSON.stringify([selected.evidence_id,batchRevision])} item={selected}
          renderPreview={latest=>!invalid(selected)&&<Preview key={selected.evidence_id} id={selected.evidence_id} latest={latest}/>}
          refresh={async () => {
            const { data } = await getEvidence();
            setEvidence(data);
            setSelected(old => old?.evidence_id === selected.evidence_id
              ? data.find(row => row.evidence_id === old.evidence_id) || null : old);
          }} />
        <Suspense fallback={<p role="status">Loading forensic report…</p>}>
          <ForensicDetails evidence={selected} />
        </Suspense>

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

function useRecord13(){
 const location=useLocation();
 const id=location.state?.record13;
 return typeof id==="string"?id:"";
}
function CustodyPage() {
  const record13=useRecord13();
  const entry12=useRef(null);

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
    setEvidenceId(record13);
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
        eyebrow="ForensiChain"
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

            <input ref={entry12} aria-label="Evidence ID" placeholder="Enter evidence ID"
              value={evidenceId} disabled={loading || submitting || !!pendingRequest || storageError || !requestReady}
              onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing)loadHistory()}}
              onChange={e=>{const value=e.target.value;setEvidenceId(value);setHistory(null);}}/>
          </div>

          <button
            className="primary-button"
            onClick={loadHistory}
            disabled={loading || submitting || !!pendingRequest || storageError || !requestReady || !evidenceId.trim()}
          >
            LOAD HISTORY
          </button>

        </div>

      </section>
      {!history && !pendingRequest && <Picker12 action="load its custody history" disabled={loading || submitting || !!pendingRequest || storageError || !requestReady}
        choose={value=>{setEvidenceId(value);setHistory(null);entry12.current?.focus();entry12.current?.scrollIntoView({block:"center"})}}/>}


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
              <div className="timeline timeline13">
                <p>{history.custody_history.length} recorded events · Displayed in returned order</p>

                {history.custody_history.map(
                  (event,index) => (
                    <div
                      className="timeline-item"
                      key={event.custody_id}
                    >

                      <div className="timeline-node">
                        {index+1}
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
  const entry12=useRef(null);
  const [id, setId] = useState(useRecord13());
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
        eyebrow="ForensiChain"
        title="Blockchain Verification"
        description="Compare the current file hash with its blockchain registration."
      />

      <section className="panel">

        <PanelHeader
          title="VERIFY EVIDENCE"
          icon={LockKeyhole}
        />

        <div className="search-row">

          <div className="search-input">
            <Search size={16} />

            <input ref={entry12} aria-label="Evidence ID" placeholder="Enter evidence ID"
              value={id} disabled={loading}
              onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing)verify()}}
              onChange={e=>{const value=e.target.value;setId(value);setResult(null);}}/>
          </div>

          <button
            className="primary-button"
            onClick={verify}
            disabled={loading || !id.trim()}
          >
            {loading
              ? "VERIFYING..."
              : "VERIFY NOW"}
          </button>

        </div>

      </section>
      {!result && <Picker12 action="verify the file" disabled={loading}
        choose={value=>{setId(value);setResult(null);entry12.current?.focus();entry12.current?.scrollIntoView({block:"center"})}}/>}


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

          <Checks13 result={result}/><div className="hash-comparison">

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
  const entry12=useRef(null);
  const [id, setId] = useState(useRecord13());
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

      const record=response.data;
      if(record?.evidence?.evidence_id!==id.trim())throw Error();
      const history=await api.get("/evidence/"+encodeURIComponent(id.trim())+"/analyses")
        .then(r=>Array.isArray(r.data)?r.data:null).catch(()=>null);
      setReport({...record,history13:history,generated13:new Date().toISOString()});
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
        eyebrow="ForensiChain"
        title="Investigation Reports"
        description="Generate a report with screening findings, custody history and blockchain records."
      />

      <section className="panel">

        <PanelHeader
          title="GENERATE INVESTIGATION REPORT"
          icon={FileSearch}
        />

        <div className="search-row">

          <div className="search-input">
            <Search size={16} />

            <input ref={entry12} aria-label="Evidence ID" placeholder="Enter evidence ID"
              value={id} disabled={loading}
              onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing)generateReport()}}
              onChange={e=>{const value=e.target.value;setId(value);setReport(null);}}/>
          </div>

          <button
            className="primary-button"
            onClick={generateReport}
            disabled={loading || !id.trim()}
          >
            {loading
              ? "GENERATING..."
              : "GENERATE REPORT"}
          </button>

        </div>

      </section>
      {!report && <Picker12 action="generate the report" disabled={loading}
        choose={value=>{setId(value);setReport(null);entry12.current?.focus();entry12.current?.scrollIntoView({block:"center"})}}/>}


      {report && (
        <article className="print13">
          <header><div><strong>ForensiChain · Investigation report</strong><p>Local replica · Verify original receipts separately.</p></div>
          <button className="ghost-button" onClick={()=>window.print()}>Print / Save PDF</button></header>
          <ReportView report={report} />
        </article>
      )}

    </PageShell>
  );
}

function Saved13({row,hash}){
 const match=/^[a-f0-9]{64}$/i.test(hash||"")&&String(row.analyzed_sha256).toLowerCase()===hash.toLowerCase();
 const result=screening(row);
 return <>
 <p>Analysis #{row.analysis_id} · Engine {row.engine_version||"Legacy"} · {row.recorded_at||row.legacy_time||"Time unavailable"}</p>
 <strong>{match?"Saved analysis hash matches registration":!row.analyzed_sha256?"No saved hash · historical result only":"Hash conflict or invalid registration · review required"}</strong>
 <p>Structural score {row.score??"Unavailable"} · {row.expert_rules?.coverage_status||"Coverage unavailable"}</p>
 <ul>{result.items.map((x,i)=><li key={i}>{x.label}</li>)}</ul>
 </>;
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
          title="LATEST SAVED SCREENING" icon={Brain}/>
        <div style={{padding:18}}>
          <small>Report assembled {report.generated13}</small>
          {!report.history13?<p>Screening history unavailable.</p>:!report.history13.length?<p>No saved screening.</p>:
            <Saved13 row={report.history13[0]} hash={report.evidence?.sha256_hash}/>}
          <p>Rule-based checks cannot establish authenticity or prove AI generation. Structural scores describe file checks only.</p>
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
        eyebrow="ForensiChain"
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
      <SecurityOverview/>
      <EmployeeRegistry />
      {creating && <UserForm reload={loadUsers} />}

      <div className="stats-grid" data-team="true">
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

      <Directory {...{users,loading,busy,note,revoke,toggle,loadUsers}}
        refresh={()=>{setNote("");loadUsers()}}/>
      <AccessHistory key={users.filter(u=>u.disabled_at).length}/>
    </PageShell>
  );
}

/* =========================================================
   ASSIGNMENTS
   ========================================================= */

function AssignmentsPage() {
  const [caseQuery,findCase]=useState("");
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
      <label>Find a case
        <input className="caseQuery12" type="search" value={caseQuery} placeholder="Search case number or title"
          onChange={e=>{findCase(e.target.value);setCaseId("")}}/>
      </label>
      <label>Case · {caseChoices(cases,caseQuery).length} available
        <select aria-label="Choose case" value={caseId} onChange={e=>setCaseId(e.target.value)}>
          <option value="">Select a case</option>
          {caseChoices(cases,caseQuery).map(c=><option key={c.case_id} value={c.case_id}>{c.case_number} · {c.title}</option>)}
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
    <div className="loading" role="status">
      <RefreshCw
        size={18}
        className="spin"
      />
      Loading records…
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
  const location=useLocation();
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
          element={<EvidencePage key={location.key} />}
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
