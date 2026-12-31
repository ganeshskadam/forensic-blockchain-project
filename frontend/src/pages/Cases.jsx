import { useEffect, useState } from 'react';
import {
  FolderOpen,
  Plus,
  Search,
  X,
  ArrowUpRight,
  RefreshCw,
} from 'lucide-react';

import { getCases, createCase } from '../api/cases';
import { useAuth } from '../auth/AuthContext';

export default function Cases() {
  const [priority,choose]=useState("");
  const [status,setStatus]=useState(new URLSearchParams(window.location.search).get("status")||"");
  const { user } = useAuth();

  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [form, setForm] = useState({
    case_number: '',
    title: '',
    description: '',
  });

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [creating, setCreating] = useState(false);

  const loadCases = async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError('');

      const response = await getCases();

      // Backend returns the array directly.
      setCases(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      console.error('Cases load failed:', err);

      setError(
        err.response?.data?.error ||
        'Unable to load cases.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadCases();
  }, []);

  const handleCreate = async (event) => {
    event.preventDefault();

    setError('');
    setSuccess('');
    setCreating(true);

    try {
      const response = await createCase({
        case_number: form.case_number.trim(),
        title: form.title.trim(),
        description: form.description.trim(),
      });

      const newCase = response.data;

      setCases((current) => [
        newCase,
        ...current,
      ]);

      setForm({
        case_number: '',
        title: '',
        description: '',
      });

      setShowCreate(false);

      setSuccess(
        `CASE ${newCase.case_number} CREATED SUCCESSFULLY`
      );
    } catch (err) {
      console.error('Create case failed:', err);

      setError(
        err.response?.data?.error ||
        'Unable to create case.'
      );
    } finally {
      setCreating(false);
    }
  };

  const filteredCases = cases.filter((item) => {
    if(priority && (item.review_priority||"normal")!==priority)return false;
    if(status && item.status!==status)return false;
    const query = search.toLowerCase();

    return (
      item.case_number?.toLowerCase().includes(query) ||
      item.title?.toLowerCase().includes(query) ||
      item.description?.toLowerCase().includes(query)
    );
  });

  if (loading) {
    return (
      <div className="loading-screen">
        LOADING CASE DATABASE...
      </div>
    );
  }

  return (
    <div className="module-page cases-page">

      <div className="module-heading">
        <div>
          <div className="eyebrow">
            <span className="status-dot" />
            CASE DATABASE
          </div>

          <h1>Cases</h1>

          <p>
            Manage forensic investigations and authorized case records.
          </p>
        </div>

        <div className="module-actions">

          <button
            className="module-button secondary"
            onClick={() => loadCases(true)}
            disabled={refreshing}
          >
            <RefreshCw
              size={15}
              className={refreshing ? 'spin' : ''}
            />
            REFRESH
          </button>

          {user?.role === 'admin' && (
            <button
              className="module-button primary"
              onClick={() => {
                setError('');
                setSuccess('');
                setShowCreate(true);
              }}
            >
              <Plus size={16} />
              CREATE CASE
            </button>
          )}

        </div>
      </div>

      {error && (
        <div className="module-alert error">
          {error}
        </div>
      )}

      {success && (
        <div className="module-alert success">
          {success}
        </div>
      )}

      <div className="switch12" role="group" aria-label="Case status">
        {["","open","closed","archived"].map(s=><button key={s} aria-pressed={status===s} onClick={()=>setStatus(s)}>
          {s?s[0].toUpperCase()+s.slice(1):"All cases"} · {cases.filter(c=>!s||c.status===s).length}</button>)}
      </div>
      <div className="cases-toolbar">

        <div className="cases-count">
          <strong>{filteredCases.length}</strong>
          <span>MATCHING CASES</span>
        </div>

        <select className="work-select" aria-label="Filter priority" value={priority} onChange={e=>choose(e.target.value)}>
          <option value="">All priorities</option><option value="urgent">Urgent</option><option value="high">High</option><option value="normal">Normal</option>
        </select>
        <button className="ghost-button" onClick={()=>{choose("");setSearch("");setStatus("")}}>Clear filters</button>
        <div className="search-box">
          <Search size={15} />

          <input
            type="text"
            aria-label="Search cases" placeholder="Case number, title or description"
            value={search}
            onChange={(event) =>
              setSearch(event.target.value)
            }
          />
        </div>

      </div>

      <section className="panel cases-panel">

        <div className="panel-header">
          <div>
            <span className="panel-kicker">
              INVESTIGATION REGISTRY
            </span>

            <h2>Case Records</h2>
          </div>

          <FolderOpen size={18} />
        </div>

        <div className="cases-table">

          <div className="cases-table-header">
            <span>CASE NUMBER</span>
            <span>TITLE</span>
            <span>CREATED</span>
            <span>STATUS</span>
            <span />
          </div>

          {filteredCases.map((item) => (
            <div
              className="case-record"
              key={item.case_id}
            >

              <div className="case-number">
                <FolderOpen size={15} />
                <strong>
                  {item.case_number}
                </strong>
              </div>

              <div className="case-title">
                <strong>
                  {item.review_priority&&item.review_priority!=="normal"&&<span className="r6priority">{item.review_priority} · </span>}{item.title}
                </strong>

                {item.description && (
                  <span>
                    {item.description}
                  </span>
                )}
              </div>

              <div className="case-date">
                {item.created_at
                  ? new Date(
                      item.created_at
                    ).toLocaleDateString()
                  : '—'}
              </div>

              <div className="case-status" data-state={item.status}>
                {item.status?.toUpperCase()||"UNKNOWN"}
              </div>

              <button
                className="case-open-button"
                title="Open case"
                onClick={() => {
                  window.location.href =
                    `/cases/${item.case_id}`;
                }}
              >
                <ArrowUpRight size={16} />
              </button>

            </div>
          ))}

          {filteredCases.length === 0 && (
            <div className="empty-state">
              {search
                ? 'NO MATCHING CASES'
                : 'NO AUTHORIZED CASES AVAILABLE'}
            </div>
          )}

        </div>

      </section>

      {showCreate && (
        <div className="modal-backdrop">

          <div className="modal-card">

            <div className="modal-header">

              <div>
                <span className="panel-kicker">
                  ADMINISTRATIVE ACTION
                </span>

                <h2>Create New Case</h2>
              </div>

              <button
                className="modal-close"
                onClick={() => setShowCreate(false)}
              >
                <X size={17} />
              </button>

            </div>

            <form
              className="case-form"
              onSubmit={handleCreate}
            >

              <label>
                CASE NUMBER
                <input
                  value={form.case_number}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      case_number: event.target.value,
                    })
                  }
                  placeholder="CASE-2026-003"
                  required
                />
              </label>

              <label>
                CASE TITLE
                <input
                  value={form.title}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      title: event.target.value,
                    })
                  }
                  placeholder="Digital Evidence Investigation"
                  required
                />
              </label>

              <label>
                DESCRIPTION
                <textarea
                  value={form.description}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      description: event.target.value,
                    })
                  }
                  placeholder="Enter investigation description..."
                  rows={5}
                />
              </label>

              <div className="modal-actions">

                <button
                  type="button"
                  className="module-button secondary"
                  onClick={() => setShowCreate(false)}
                >
                  CANCEL
                </button>

                <button
                  type="submit"
                  className="module-button primary"
                  disabled={creating}
                >
                  <Plus size={15} />
                  {creating
                    ? 'CREATING...'
                    : 'CREATE CASE'}
                </button>

              </div>

            </form>

          </div>

        </div>
      )}

    </div>
  );
}
