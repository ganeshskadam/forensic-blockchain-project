import { useEffect, useState } from "react";
import api from "../api/axiosClient";

export default function AdminSecurity() {
  const [active,setActive] = useState(null);
  const [code,setCode] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api.get("/auth/approval",{signal:controller.signal})
      .then(r => setActive(r.data.configured))
      .catch(() => { if (!controller.signal.aborted) setMessage("Unable to check approval status. Reopen this panel."); });
    return () => controller.abort();
  },[]);
  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => {
      setCode("");
      setMessage("Setup expired. Generate another code.");
    },300000);
    return () => clearTimeout(timer);
  },[code]);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (code) {
        await api.post("/auth/approval/activate",{code});
        setActive(true);
        setCode("");
        setMessage("Approval code active. You can now create an administrator.");
      } else {
        const body = Object.fromEntries(new FormData(form));
        form.reset();
        const result = await api.post("/auth/approval/prepare",body);
        setCode(result.data.code);
      }
    } catch (err) {
      if (err.response?.status === 409) setCode("");
      setMessage(err.response?.data?.error || "Request interrupted. Check your approval status before retrying.");
    } finally { setBusy(false); }
  }
  return <section className="panel" style={{padding:24,marginBottom:24}}>
    <h2>Admin security</h2>
    <p>Approval code for your account · {active === null ? "Checking…" : active ? "Active" : "Not set up"}</p>
    {active !== null && <form onSubmit={submit} style={{display:"grid",gap:16,maxWidth:600,marginTop:18}}>
      {code ? <>
        <p>Save this code in your password manager. It will only appear here. Activate within five minutes.</p>
        <code style={{userSelect:"all",overflowWrap:"anywhere",fontSize:18}}>{code}</code>
        <label style={{display:"flex",alignItems:"center",gap:10}}>
          <input style={{width:"auto",height:"auto"}} type="checkbox" required/> I saved my new approval code
        </label>
        <button className="primary-button" disabled={busy}>Activate code</button>
        <button className="ghost-button" type="button" disabled={busy} onClick={()=>{setCode("");setMessage("No code activated.");}}>Cancel</button>
      </> : <>
        <p>Required only when granting full administrator access. {active && "Your existing code remains valid until you activate its replacement."}</p>
        <label>Current administrator password<input type="password" name="currentPassword" required autoComplete="current-password"/></label>
        {active && <label>Current approval code<input type="password" name="approvalAnswer" required autoComplete="off"/></label>}
        <button className="primary-button" disabled={busy}>{active ? "Generate replacement code" : "Generate approval code"}</button>
      </>}
    </form>}
    <p role="status">{message}</p>
  </section>;
}
