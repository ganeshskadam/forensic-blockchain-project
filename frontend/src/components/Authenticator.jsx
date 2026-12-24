import PersonalPDF from "./PersonalPDF";
import {useEffect,useState} from "react";
import api from "../api/axiosClient";
import "./Authenticator.css";

export function Authenticator({step,advance,finish,cancel}){
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  const [saved,setSaved]=useState(false);
  const enroll=step.stage==="enroll";
  const [renew,setRenew]=useState(false);
  const [rotate,setRotate]=useState(false);
  useEffect(()=>{
    const timer=setTimeout(cancel,300000);
    return ()=>clearTimeout(timer);
  },[step]);
  async function verify(e){
    e.preventDefault();
    if(busy)return;
    const form=e.currentTarget;
    const code=form.elements.factor.value;
    if(renew&&!window.confirm("Replace all eight codes and your offline key, and sign out other sessions? All previous recovery copies will stop working."))return;
    if(rotate&&!window.confirm("Replace your offline key and sign out other sessions? Your old key will stop working."))return;
    wait(true);fail("");
    try{
      const {data}=await api.post("/auth/authenticator/verify",{challenge:step.challenge,code,rotate,renew});
      form.reset();
      if(data.challenge||data.codes||data.emergency)advance(data);
      else if(data.token&&data.user)finish(data);
      else throw Error();
    }catch(err){fail(err.response?.data?.error||"Verification unavailable. Sign in again.")}
    finally{wait(false)}
  }
  return <main className="fcFactor"><section>
    <strong style={{display:"flex",alignItems:"center",gap:10}}><img src="/forensichain.png" width="46" height="46" alt="" style={{borderRadius:12,margin:0}}/>ForensiChain · Account security</strong>
    {step.codes||step.emergency?<>
      {step.emergency&&<>
        <h1>Save your personal offline key</h1>
        <p>Admin #{step.user.user_id} · {step.user.email}</p>
        <p>This key appears once. Keep it offline, separate from your password and phone. Any previous offline key is now invalid.</p>
        <code style={{display:"block",userSelect:"all",wordBreak:"break-all",fontSize:16}}>{step.emergency}</code>
        <p>If you lose your phone and recovery codes, sign in with your password and enter this key at the next step. Only you can replace your authenticator.</p>
      </>}
      {step.codes&&<>
      <h1>Save your recovery codes</h1>
      <p>Keep these codes in a password manager or somewhere secure away from your phone. They appear once. Replacing your phone invalidates this entire set.</p>
      <pre>{step.codes.join("\n")}</pre>
      </>}
      {step.emergency&&step.codes&&<PersonalPDF step={step}/>}
      <label><input type="checkbox" checked={saved} onChange={e=>setSaved(e.target.checked)}/> I saved {step.emergency?(step.codes?"my offline key and recovery codes":"my offline key"):"my recovery codes"}.</label>
      <button disabled={!saved} onClick={()=>finish(step)}>Continue to dashboard</button>
    </>:<>
      <h1>{enroll?"Connect your authenticator":"Verify your sign-in"}</h1>
      {enroll?<><p>Open Google Authenticator or Aegis. Tap + and scan this QR code. Keep the QR code and key private.</p>
        <img width="228" height="228" src={step.qr} alt="Private authenticator setup QR code"/>
        <details><summary>Enter a setup key instead</summary><p>Choose time based. Use this key only in your authenticator.</p><code>{step.manual}</code></details>
      </>:<p>Enter the current six-digit app code. Lost your phone? Enter one recovery code to connect a replacement.</p>}
      {step.admin&&!enroll&&<p>You can also enter your own FC- offline key here to replace your authenticator. Never send it to another admin.</p>}
      <form onSubmit={verify}>
        <label>{enroll?"Six-digit app code":"App or recovery code"}
          <input name="factor" autoComplete="one-time-code" required maxLength={64} type="password" spellCheck={false} autoCapitalize="off" placeholder="Enter code" />
        </label>
        {step.admin&&!enroll&&step.hasOfflineKey&&<label>
          <input type="checkbox" checked={rotate} disabled={renew} onChange={e=>setRotate(e.target.checked)}/> Replace my offline key after verifying with my app
        </label>}
        {step.admin&&!enroll&&<label>
          <input type="checkbox" checked={renew} onChange={e=>{setRenew(e.target.checked);setRotate(false)}}/> Generate a new offline key and eight new codes for encrypted PDF delivery
          <small style={{display:"block"}}>This replaces your old set. Email delivery is optional.</small>
        </label>}
        {error&&<p role="alert">{error}</p>}
        <button disabled={busy}>{busy?"Checking…":enroll?"Confirm authenticator":"Verify"}</button>
      </form>
    </>}
    <p>This screen closes after five minutes.</p>
    <button disabled={busy} className="fcBack" onClick={cancel}>Back to sign in</button>
  </section></main>
}

export function Assist({account,reload}){
  const [show,toggle]=useState(false);
  const [code,setCode]=useState("");
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  function close(){toggle(false);setCode("");fail("")}
  useEffect(()=>{
    if(!code)return;
    const timer=setTimeout(close,60000);
    return ()=>clearTimeout(timer);
  },[code]);
  async function issue(e){
    e.preventDefault();
    const form=e.currentTarget;
    const fields=Object.fromEntries(new FormData(form));
    wait(true);fail("");
    try{
      const {data}=await api.post("/auth/authenticator/assist",{...fields,target:account.user_id,version:account.session_version});
      setCode(data.code);
    }catch(err){fail(err.response?.data?.error||"Recovery failed. Refresh accounts.")}
    finally{form.reset();wait(false)}
  }
  if(!show)return <button className="ghost-button" onClick={()=>toggle(true)}>Lost phone</button>;
  return <div className="fcAssist">
    {code?<><p>Give this code privately to the verified user. Valid for 15 minutes. Hidden after 60 seconds.</p><code>{code}</code></>:<form onSubmit={issue}>
      <p>Verify {account.full_name} in person. Issuing a code signs out their active sessions. They still need their password and a new authenticator.</p>
      <label><input type="checkbox" required/> Identity checked</label>
      <input type="password" name="currentPassword" autoComplete="off" required aria-label="Administrator password" placeholder="Admin password"/>
      <input type="password" name="approvalAnswer" autoComplete="off" required aria-label="Admin approval code" placeholder="Admin approval code"/>
      {error&&<p role="alert">{error}</p>}
      <button className="ghost-button" disabled={busy}>Issue recovery code</button>
    </form>}
    <button className="ghost-button" disabled={busy} onClick={()=>{close();if(code)reload()}}>Close</button>
  </div>
}
