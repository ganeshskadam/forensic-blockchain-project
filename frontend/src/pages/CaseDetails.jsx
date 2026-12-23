import {Priority} from "../components/ReviewSummary";
import CaseActivity from "../components/CaseActivity";
import {StatusControl} from "../components/Workspace";
import {useAuth} from "../auth/AuthContext";
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  FolderOpen,
  ShieldCheck,
  CalendarDays,
  User,
  FileSearch,
  Activity,
  AlertTriangle,
} from 'lucide-react';

import { getCase } from '../api/cases';

export default function CaseDetails() {
  const {user}=useAuth();
  const { id } = useParams();
  const navigate = useNavigate();

  const [caseData, setCaseData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadCase() {
      try {
        setLoading(true);
        setError('');

        const response = await getCase(id);
        setCaseData(response.data);
      } catch (err) {
        console.error('Case details load failed:', err);

        setError(
          err.response?.data?.error ||
          'Unable to load case details.'
        );
      } finally {
        setLoading(false);
      }
    }

    loadCase();
  }, [id]);

  if (loading) {
    return (
      <div className="case-details-loading">
        <span className="status-dot" />
        LOADING CASE RECORD...
      </div>
    );
  }

  if (error) {
    return (
      <div className="case-details-page">
        <button
          className="ghost-button case-back-button"
          onClick={() => navigate('/cases')}
        >
          <ArrowLeft size={15} />
          BACK TO CASES
        </button>

        <div className="case-error-panel">
          <AlertTriangle size={28} />

          <div>
            <span className="panel-kicker">
              ACCESS ERROR
            </span>

            <h2>Unable to Open Case</h2>

            <p>{error}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="case-details-page">

      {/* HEADER */}
      <div className="case-details-header">

        <div>
          <button
            className="ghost-button case-back-button"
            onClick={() => navigate('/cases')}
          >
            <ArrowLeft size={15} />
            BACK TO CASES
          </button>

          <div className="eyebrow case-details-eyebrow">
            <span className="status-dot" />
            CASE DATABASE
          </div>

          <h1>{caseData.case_number}</h1>

          <p>
            {caseData.title}
          </p>
        </div>

        <div className="case-status-large">
          <span className="status-dot" />
          {String(caseData.status || 'Unknown').toUpperCase()}
        </div>

      </div>

      {/* CASE SUMMARY */}
      {user?.role==="admin"&&<StatusControl record={caseData} onChange={setCaseData}/>}
      <Priority key={caseData.case_id} record={caseData} admin={user?.role==="admin"} onChange={setCaseData}/>
      <CaseActivity record={caseData} id={caseData.case_id} key={caseData.case_id+"-"+caseData.status+"-"+caseData.review_priority}/>
      <div className="case-details-grid">

        <section className="panel case-summary-panel">

          <div className="panel-header">
            <div>
              <span className="panel-kicker">
                INVESTIGATION RECORD
              </span>

              <h2>Case Information</h2>
            </div>

            <FolderOpen size={18} />
          </div>

          <div className="case-info-grid">

            <InfoItem
              icon={FolderOpen}
              label="CASE NUMBER"
              value={caseData.case_number}
            />

            <InfoItem
              icon={ShieldCheck}
              label="STATUS"
              value={String(
                caseData.status || 'Unknown'
              ).toUpperCase()}
            />

            <InfoItem
              icon={CalendarDays}
              label="CREATED"
              value={formatDate(caseData.created_at)}
            />

            <InfoItem
              icon={User}
              label="CREATED BY"
              value={
                caseData.created_by
                  ? `USER #${caseData.created_by}`
                  : 'SYSTEM'
              }
            />

          </div>

        </section>

        {/* QUICK SERVICES */}
        <section className="panel">

          <div className="panel-header">
            <div>
              <span className="panel-kicker">
                FORENSIC SERVICES
              </span>

              <h2>Investigation Tools</h2>
            </div>

            <Activity size={18} />
          </div>

          <div className="case-tool-list">

            <button
              className="case-tool"
              onClick={() => navigate('/evidence?case='+caseData.case_id)}
            >
              <span className="case-tool-icon">
                <FileSearch size={18} />
              </span>

              <span>
                <strong>EVIDENCE REGISTRY</strong>
                <small>
                  View registered forensic evidence
                </small>
              </span>
            </button>

            <button
              className="case-tool"
              onClick={() => navigate('/verification')}
            >
              <span className="case-tool-icon">
                <ShieldCheck size={18} />
              </span>

              <span>
                <strong>BLOCKCHAIN VERIFICATION</strong>
                <small>
                  Verify evidence integrity
                </small>
              </span>
            </button>

            <button
              className="case-tool"
              onClick={() => navigate('/reports')}
            >
              <span className="case-tool-icon">
                <Activity size={18} />
              </span>

              <span>
                <strong>INVESTIGATION REPORTS</strong>
                <small>
                  Review forensic investigation reports
                </small>
              </span>
            </button>

          </div>

        </section>

      </div>

      {/* DESCRIPTION */}
      <section className="panel case-description-panel">

        <div className="panel-header">
          <div>
            <span className="panel-kicker">
              CASE BRIEF
            </span>

            <h2>Investigation Description</h2>
          </div>
        </div>

        <div className="case-description">
          {caseData.description || (
            <span className="muted-text">
              No investigation description has been provided.
            </span>
          )}
        </div>

      </section>

      {/* AI PLACEHOLDER — NEXT PHASE */}
    </div>
  );
}

function InfoItem({
  icon: Icon,
  label,
  value,
}) {
  return (
    <div className="case-info-item">

      <div className="case-info-icon">
        <Icon size={17} />
      </div>

      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>

    </div>
  );
}

function formatDate(value) {
  if (!value) {
    return 'NOT AVAILABLE';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
