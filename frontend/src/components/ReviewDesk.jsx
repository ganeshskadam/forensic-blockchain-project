import {PasswordButton} from "./AccountTools";
import EvidenceName from "./EvidenceName";
import { suggestedName } from "./filename.mjs";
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

import { useRef } from "react";
import { LogOut, RefreshCw, Search, FolderOpen, Files, History, ShieldAlert, FileText } from "lucide-react";
import "./ReviewDesk.css";

const digestOK = row => /^[a-f0-9]{64}$/i.test(row.sha256_hash ?? "");
export function ReviewDesk({user, logout}) {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("loading");
  const [query,setQuery] = useState("");
  const [scope,setScope] = useState("");
  const [id,setId] = useState("");
  const [tab,setTab] = useState("screen");
  const pending = useRef();
  const [revision,setRevision] = useState(0);
  const legal = user.role === "legal_staff";
  async function load(){
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setStatus("loading");
    try {
      const response = await api.get("/evidence/review/assigned",{signal:request.signal});
      if (!request.signal.aborted) {
        setRows(response.data);
        setStatus("ready");
      }
    } catch {
      if (!request.signal.aborted) {setRows([]);setStatus("error");}
    }
  }
  useEffect(()=>{load();window.addEventListener("focus",load);return ()=>{window.removeEventListener("focus",load);pending.current?.abort()};},[]);
  const cases = [...new Set(rows.map(row=>String(row.case_id)))];
  const filtered = rows.filter(row => (!scope || scope===String(row.case_id)) &&
    [row.evidence_id,row.file_name,suggestedName(row.file_name),row.sha256_hash].some(value=>String(value??"").toLowerCase().includes(query.trim().toLowerCase())));
  const item = filtered.find(row=>row.evidence_id===id) ?? filtered[0];
  const metrics = [
    [FolderOpen,"Cases with evidence",cases.length],
    [Files,"Assigned evidence",rows.length],
    [History,"Custody events",rows.reduce((n,row)=>n+row.custody.length,0)],
    [ShieldAlert,"Invalid hash format",rows.filter(row=>!digestOK(row)).length]
  ];
  return <div className="rd">
    <aside>
      <strong><img src="/forensichain.png" alt="" width="34" height="34" style={{verticalAlign:"middle",borderRadius:9}}/> ForensiChain</strong>
      <nav aria-label="Review navigation">
        <a href="#registry"><Files/>Evidence registry</a>
        <a href="#record" onClick={()=>setTab("screen")}><FileText/>Screening history</a>
        <a href="#record" onClick={()=>setTab("custody")}><History/>Custody history</a>
      </nav>
      <footer><b>{user.full_name || user.email}</b><small>{legal?"Legal staff":"Forensic analyst"}</small>
        <PasswordButton/>
        <button onClick={logout}><LogOut/>Sign out</button>
      </footer>
    </aside>
    <main>
      <header><div><small>{legal?"Read-only access":"Screening and review"} / Assigned cases</small>
        <h1>{legal?"Legal review":"Forensic analysis"}</h1></div>
        <button disabled={status==="loading"} onClick={()=>{setRevision(n=>n+1);load();}}><RefreshCw/>Refresh evidence</button>
      </header>
      <div className="rd-metrics">{metrics.map(([Icon,label,n])=>
        <div key={label}><Icon/><div>{label}<b>{status==="ready"?n:"—"}</b></div></div>)}</div>
      <section className="rd-grid">
        <div id="registry">
          <h2>Evidence registry <span>{filtered.length}</span></h2>
          <label><Search/><input type="search" aria-label="Search evidence" placeholder="ID, filename or SHA-256" value={query} onChange={e=>setQuery(e.target.value)}/></label>
          <select aria-label="Filter case" value={scope} onChange={e=>setScope(e.target.value)}>
            <option value="">All assigned cases</option>
            {cases.map(c=><option key={c} value={c}>Case {c}</option>)}
          </select>
          <div className="rd-list">{filtered.map(row=>
            <button key={row.evidence_id} aria-pressed={item===row} onClick={()=>setId(row.evidence_id)}>
              <small>Case {row.case_id} · {row.evidence_id}</small>
              <b><EvidenceName name={row.file_name}/></b>{!digestOK(row)&&<em>Invalid registered hash</em>}
            </button>)}</div>
        </div>
        <article id="record">
          {status==="error"?<p role="alert">Unable to load evidence. Try refreshing.</p>:
            !item?<p role="status">{status==="loading"?"Loading evidence…":!rows.length?"No evidence in your assigned cases.":"No matches. Clear the search or change the case filter."}</p>:
            <>
              <small>Case {item.case_id} / {item.evidence_id}</small>
              <h2><EvidenceName name={item.file_name}/></h2>
              <p>Registered SHA-256</p><code>{item.sha256_hash || "Missing"}</code>
              {!digestOK(item)&&<em>Invalid registered SHA-256 format. Screening disabled.</em>}
              <div className="rd-tabs">
                <button aria-pressed={tab==="screen"} onClick={()=>setTab("screen")}>Screening</button>
                <button aria-pressed={tab==="custody"} onClick={()=>setTab("custody")}>Custody ({item.custody.length})</button>
              </div>
              <div hidden={tab!=="screen"}>
                <AnalysisHistory key={revision+"-"+item.evidence_id} item={item} refresh={load} review readOnly={legal||!digestOK(item)}/>
              </div>
              {tab==="custody"&&<section>
                <h3>Custody history</h3>
                <p>Labels use the local replay manifest. Receipt verification is a separate audit check.</p>
                {!item.custody.length&&<p>No recorded events.</p>}
                {item.custody.map(event=><div className="rd-event" key={event.id}>
                  <b>{event.action}</b><p>{event.at}</p><p>{{historical:"Historical transaction",unlisted:"Stored transaction · No replay entry",review:"Reference mismatch or incomplete entry · Review required"}[event.reference] || "Stored transaction · Replay status unavailable"}</p>
                  <code>{event.transaction || "No transaction recorded"}</code>
                  {event.replicaTx && <><p>Reconstructed local transaction</p><code>{event.replicaTx}</code></>}
                </div>)}
              </section>}
            </>}
        </article>
      </section>
    </main>
  </div>;
}
