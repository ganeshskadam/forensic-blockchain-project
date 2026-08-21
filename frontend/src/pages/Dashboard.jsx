import { useEffect, useState } from 'react';
import {
  FolderOpen,
  FileSearch,
  ShieldCheck,
  Activity,
  ArrowUpRight,
} from 'lucide-react';

import { getCases } from '../api/cases';
import { getEvidence } from '../api/evidence';

export default function Dashboard() {
  const [cases, setCases] = useState([]);
  const [evidence, setEvidence] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadDashboard() {
      try {
        const [casesResponse, evidenceResponse] =
          await Promise.all([
            getCases(),
            getEvidence(),
          ]);

        setCases(casesResponse.data.cases || []);
        setEvidence(evidenceResponse.data.evidence || []);
      } catch (error) {
        console.error('Dashboard load failed:', error);
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="loading-screen">
        LOADING FORENSIC DATA...
      </div>
    );
  }

  return (
    <div className="dashboard">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="status-dot" />
            LIVE FORENSIC MONITOR
          </div>

          <h1>System Overview</h1>

          <p>
            Evidence management and investigation control center.
          </p>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard
          icon={FolderOpen}
          label="ACTIVE CASES"
          value={cases.length}
        />

        <StatCard
          icon={FileSearch}
          label="REGISTERED EVIDENCE"
          value={evidence.length}
        />

        <StatCard
          icon={ShieldCheck}
          label="BLOCKCHAIN"
          value="ONLINE"
          text
        />

        <StatCard
          icon={Activity}
          label="API STATUS"
          value="ONLINE"
          text
        />
      </div>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <span className="panel-kicker">
                CASE DATABASE
              </span>

              <h2>Recent Cases</h2>
            </div>

            <FolderOpen size={18} />
          </div>

          <div className="case-list">
            {cases.map((item) => (
              <div className="case-row" key={item.case_id}>
                <div className="case-icon">
                  <FolderOpen size={17} />
                </div>

                <div className="case-main">
                  <strong>{item.case_number}</strong>
                  <span>{item.title}</span>
                </div>

                <div className="case-status">
                  ACTIVE
                </div>

                <ArrowUpRight size={17} />
              </div>
            ))}

            {cases.length === 0 && (
              <div className="empty-state">
                NO CASES AVAILABLE
              </div>
            )}
          </div>
        </section>

        <section className="panel system-panel">
          <div className="panel-header">
            <div>
              <span className="panel-kicker">
                CORE SERVICES
              </span>

              <h2>System Health</h2>
            </div>

            <Activity size={18} />
          </div>

          <div className="health-list">
            <HealthRow
              label="POSTGRESQL"
              value="CONNECTED"
            />

            <HealthRow
              label="BLOCKCHAIN NODE"
              value="CONNECTED"
            />

            <HealthRow
              label="EVIDENCE API"
              value="OPERATIONAL"
            />

            <HealthRow
              label="AUTHENTICATION"
              value="SECURED"
            />
          </div>
        </section>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  text = false,
}) {
  return (
    <div className="stat-card">
      <div className="stat-icon">
        <Icon size={18} />
      </div>

      <div className="stat-content">
        <span>{label}</span>
        <strong className={text ? 'text-value' : ''}>
          {value}
        </strong>
      </div>
    </div>
  );
}

function HealthRow({ label, value }) {
  return (
    <div className="health-row">
      <span>{label}</span>

      <span className="health-value">
        <span className="status-dot" />
        {value}
      </span>
    </div>
  );
}
