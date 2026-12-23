import {useState} from "react";
import api from "../api/axiosClient";

export default function RecoveryExport(){
  const [busy,setBusy]=useState(false),[message,show]=useState("");
  async function submit(e){
    e.preventDefault();
    if(busy)return;
    const form=e.currentTarget;
    const password=form.elements.secret.value;
    if(password.trim().length<12||password!==form.elements.repeat.value){
      show("Enter matching passwords of at least 12 characters.");return;
    }
    setBusy(true);show("Checking recovery files and preparing the PDF…");
    try{
      const response=await api.post("/auth/recovery-report",{password},{responseType:"blob"});
      const link=document.createElement("a");
      const url=URL.createObjectURL(response.data);
      link.href=url;
      link.download="recovery-"+new Date().toISOString().replace(/[:.]/g,"-")+".zip";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      show("Download requested. Extract the ZIP privately and verify SHA256SUMS.");
    }catch(error){
      show(error.response?.status===409?"Run a master audit before exporting.":"Export unavailable. Check the saved audit files and your admin session.");
    }finally{form.reset();setBusy(false)}
  }
  return <details className="r8module">
    <summary>Export recovery and exception report</summary>
    <p>Encrypted ZIP with a PDF and SHA-256 checksum. Includes private review notes, file hashes and the latest saved audit. Use a separate archive password and keep it safe.</p>
    <form className="r5controls" onSubmit={submit}>
      <label>ZIP password <input type="password" name="secret" required minLength={12} maxLength={128} placeholder="12–128 characters" autoComplete="new-password" disabled={busy}/></label>
      <label>Confirm password <input type="password" name="repeat" required maxLength={128} autoComplete="new-password" disabled={busy}/></label>
      <button disabled={busy}>{busy?"Preparing…":"Download encrypted ZIP"}</button>
    </form>
    <p role="status">{message}</p>
  </details>
}
