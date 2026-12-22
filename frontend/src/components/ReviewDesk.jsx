import { useEffect, useState } from "react";
import api from "../api/axiosClient";
import AnalysisHistory from "./AnalysisHistory";

export function UserForm({ reload }) {
  const [admin, setAdmin] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function create(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (busy) return;
    const account = Object.fromEntries(new FormData(form));
    if (account.role === "admin" && !window.confirm(
      "Grant " + account.email + " administrator access to all cases and user management?"
    )) return;
    setMessage("");
    setBusy(true);
    try {
      await api.post("/auth/users", account);
      form.reset();
      setAdmin(false);
      setMessage(account.role === "admin" ? "Administrator account created."
        : "Account created. Open Assign Cases to grant access.");
      await reload();
    } catch (error) {
      setMessage(error.response?.data?.error || "Unable to create account.");
    } finally {
      for (const key of ["currentPassword","approvalAnswer"]) {
        const input = form.elements.namedItem(key);
        if (input) input.value = "";
      }
      setBusy(false);
    }
  }
  return <section className="panel" style={{padding:20, marginBottom:20}}>
    <h2>Create user</h2>
    <form onSubmit={create} style={{display:"grid", gap:14, marginTop:16}}>
      <label>Full name<input name="full_name" required maxLength={150}/></label>
      <label>Email<input name="email" type="email" required maxLength={150}/></label>
      <label>New user password<input name="password" type="password" autoComplete="new-password" required minLength={8}/></label>
      <label>Role<select name="role" disabled={busy} onChange={e => {setAdmin(e.target.value === "admin"); setMessage("");}} required defaultValue="">
        <option value="" disabled>Select a role</option>
        <option value="investigator">Investigator</option>
        <option value="legal_staff">Legal staff · Read only</option>
        <option value="forensic_analyst">Forensic analyst · Can repeat screening</option>
        <option value="admin">Administrator · Full access</option>
      </select></label>
      {admin && <fieldset style={{display:"grid",gap:12,padding:16}}>
        <legend>Full administrator access</legend>
        <label>Your current administrator password
          <input type="password" name="currentPassword" required autoComplete="current-password"/>
        </label>
        <label>What is your private administrator approval code?
          <input type="password" name="approvalAnswer" required autoComplete="off" spellCheck={false}/>
        </label>
        <small>Manage your personal approval code in Users → Admin security.</small>
      </fieldset>}
      <button className="primary-button" disabled={busy}>Create account</button>
      <span role="status">{message}</span>
    </form>
  </section>;
}

export function ReviewDesk({user, logout}) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  const [id, setId] = useState("");
  const legal = user.role === "legal_staff";
  async function load() {
    setError(false);
    try {
      setRows((await api.get("/evidence/review/assigned")).data);
    } catch {
      setRows(null);
      setError(true);
    }
  }
  useEffect(() => { load(); }, []);
  const item = rows?.find(row => row.evidence_id === id);
  return <main style={{maxWidth:960, margin:"auto", padding:"4vh 5vw", overflowWrap:"anywhere"}}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
      <h1>{legal ? "Legal review" : "Forensic analysis"}</h1>
      <button className="ghost-button" onClick={logout}>Sign out</button>
    </header>
    <p>{legal ? "Read-only access" : "Screening and review"} · Assigned cases only</p>
    <button className="ghost-button" onClick={load}>Refresh evidence</button>
    {error ? <p role="alert">Unable to load evidence. Try refreshing.</p> :
      !rows ? <p>Loading…</p> : rows.length === 0 ? <p>No evidence in your assigned cases.</p> :
      <label>Evidence<select value={id} onChange={event => setId(event.target.value)}>
        <option value="">Select a record</option>
        {rows.map(row => <option key={row.evidence_id} value={row.evidence_id}>
          Case {row.case_id} · {row.evidence_id} · {row.file_name}
        </option>)}
      </select></label>}
    {item && <article className="panel" style={{padding:24, marginTop:20}}>
      <h2>{item.file_name}</h2>
      <p>Registered SHA-256</p><code>{item.sha256_hash || "Unavailable"}</code>
      <AnalysisHistory key={id} item={item} refresh={load} review readOnly={legal}/>
      <h3>Custody history</h3>
      <p>Stored transaction references may belong to a previous local chain.</p>
      {!item.custody.length && <p>No recorded events.</p>}
      {item.custody.map(event => <p key={event.id}>
        {event.action} · {event.at}<br/><code>{event.transaction || "No transaction recorded"}</code>
      </p>)}
    </article>}
  </main>;
}
