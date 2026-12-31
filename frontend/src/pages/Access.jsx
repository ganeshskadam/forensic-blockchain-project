import {Authenticator} from "../components/Authenticator";
import {useRef,useState,useEffect} from "react";
import {Navigate,useNavigate} from "react-router-dom";
import {ArrowRight,CheckCircle2,Eye,EyeOff,Fingerprint,LoaderCircle,LockKeyhole,Mail,UserRound,TriangleAlert} from "lucide-react";
import api from "../api/axiosClient";
import {register} from "../api/auth";
import {useAuth} from "../auth/AuthContext";
import "./Access.css";

function Secret({name,label,creating,disabled}){
  const [shown,toggle]=useState(false);
  return <div className="access-field">
    <label htmlFor={name}>{label}</label>
    <div><LockKeyhole/><input id={name} name={name} required disabled={disabled}
      type={shown?"text":"password"} autoComplete={creating?"new-password":"current-password"}
      minLength={creating?12:undefined} placeholder={creating?"At least 12 characters":"Enter your password"}/>
      <button type="button" disabled={disabled} aria-label={(shown?"Hide ":"Show ")+label.toLowerCase()}
        onClick={()=>toggle(!shown)}>{shown?<EyeOff/>:<Eye/>}</button>
    </div>
  </div>;
}

export default function Login(){
  const {user,loginUser}=useAuth();
  const navigate=useNavigate();
  const [factor,setFactor]=useState(null);
  const [creating,mode]=useState(false);
  const [setup,setSetup]=useState(false);
  const [sent,setSent]=useState(false);
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  const [success,notify]=useState("");
  const [email,setEmail]=useState("");
  const [until,setUntil]=useState(0);
  const [now,tick]=useState(Date.now);
  const remaining=Math.max(0,Math.ceil((until-now)/1000));
  const cooldown=Math.max(0,remaining-240);
  useEffect(()=>{
    if(!until)return;
    const timer=setInterval(()=>tick(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[until]);
  const submitting=useRef(false);
  if(user)return <Navigate to="/dashboard" replace/>;
  function finish(data){
    loginUser(data.token,data.user);
    navigate("/dashboard",{replace:true});
  }
  if(factor)return <Authenticator key={factor.challenge||"saved"} step={factor} advance={setFactor} finish={finish} cancel={()=>setFactor(null)}/>;
  function switchMode(next){
    setUntil(0);setSetup(false);setSent(false);mode(next);fail("");notify("");
  }
  async function submit(event){
    event.preventDefault();
    if(submitting.current)return;
    const form=event.currentTarget;
    const resend=event.nativeEvent.submitter?.value==="resend";
    if(resend && (!form.elements.employee_id.reportValidity() || !form.elements.email.reportValidity()))return;
    const values=new FormData(form);
    const password=values.get("password");
    const address=values.get("email").trim();
    fail("");notify("");
    submitting.current=true;wait(true);
    try{
      if(creating){
        const pair={employee_id:values.get("employee_id").trim(),email:address,setup};
        if(!sent||resend){
          if(cooldown)return;
          const started=Date.now();
          const {data}=await register(pair);
          if(form.elements.code)form.elements.code.value="";
          tick(Date.now());setUntil(started+300000);
          setSent(true);notify(data.message);
        }else{
          if(setup&&password!==values.get("confirm"))throw {response:{data:{error:"Passwords do not match."}}};
          const {data}=await api.post("/auth/register/confirm",{...pair,code:values.get("code"),password:setup?password:undefined});
          switchMode(false);setEmail(address.toLowerCase());notify(data.message);
        }
      }else{
        const {data}=await api.post("/auth/login",{email:address,password,enroll:values.has("enroll")});
        if(data?.challenge){setFactor(data);return}
        if(!data?.token||!data?.user)throw Error();
        loginUser(data.token,data.user);
        navigate("/dashboard",{replace:true});
      }
    }catch(err){
      const message=err.response?.data?.error;
      fail(typeof message==="string"?message:creating?"Could not confirm registration. Check your connection before retrying.":"Unable to sign in. Check your connection and credentials.");
    }finally{wait(false);submitting.current=false}
  }
  return <main className="access10">
    <div className="access-frame">
      <section className="access-art" aria-label="ForensiChain">
        <div className="access-brand"><img src="/forensichain.png" width="40" height="40" alt="" style={{borderRadius:10}}/>ForensiChain</div>
        <div className="access-print" aria-hidden="true">
          <svg viewBox="0 0 320 320">
            {[100,126,151].map(r=><circle key={r} cx="160" cy="160" r={r} fill="none" stroke="#4bddbe" opacity=".25"/>)}
            <circle cx="160" cy="160" r="141" fill="none" stroke="#61e5c8" strokeWidth="6" strokeDasharray="1 8" opacity=".45"/>
            <path d="M49 82V49H82 M238 49H271V82 M271 238V271H238 M82 271H49V238" stroke="currentColor" strokeWidth="2" fill="none"/>
            <circle cx="286" cy="160" r="4" fill="currentColor"/>
            <circle cx="34" cy="160" r="4" fill="currentColor"/>
          </svg>
          <Fingerprint strokeWidth={1.05}/>
        </div>
        <div className="access-copy"><strong>Forensic evidence workspace</strong>
          <p>Manage cases, review evidence and trace custody history in one place.</p></div>
      </section>
      <section className="access-panel" aria-labelledby="access-heading">
        <h1 id="access-heading">{creating?(setup?"Finish setup":"Request access"):"Sign in"}</h1>
        <p>{creating?(setup?"Use the Password setup code email sent after approval. If it is missing, request a new code below.":"Verify your official email first. An administrator must approve your request."):"Use your ForensiChain account to continue."}</p>
        <form key={creating?"signup":"login"} onSubmit={submit} aria-busy={busy}>
          {creating&&<div className="access-field"><label htmlFor="employee_id">Employee ID</label>
            <div><UserRound/><input name="employee_id" id="employee_id" autoComplete="off" required maxLength={40} placeholder="EMP-001" disabled={busy}/></div></div>}
          <div className="access-field"><label htmlFor="email">{creating?"Official email":"Email address"}</label>
            <div><Mail/><input name="email" id="email" type="email" autoComplete="username" required
              maxLength={150} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" disabled={busy}/></div></div>
          {creating&&sent&&<>
            <div className="access-field"><label htmlFor="code">{setup?"Password setup code":"Email verification code"}</label>
              <div><Mail/><input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{8}" maxLength={8} disabled={busy} placeholder="8 digits"/></div>
            </div>
            {setup&&<><Secret name="password" label="New password" creating disabled={busy}/>
              <Secret name="confirm" label="Confirm password" creating disabled={busy}/></>}
          </>}
          {!creating&&<Secret name="password" label="Password" creating={false} disabled={busy}/>}
          {!creating&&<label style={{color:"#c7ddd9",fontSize:14}}><input type="checkbox" name="enroll"/> Connect an authenticator on this sign-in</label>}
          {error&&<div className="access-note" role="alert"><TriangleAlert size={18}/>{error}</div>}
          {success&&<div className="access-note" role="status"><CheckCircle2 size={18}/>{success}</div>}
          <button className="access-submit" type="submit" disabled={busy}>
            {busy?<><LoaderCircle className="access-spin"/>{creating?"Please wait…":"Signing in…"}</>:<>{creating?(sent?(setup?"Set password":"Verify email"):"Send code"):"Sign in"}<ArrowRight/></>}
          </button>
          {creating&&sent&&<>
            <div className="access-switch">
              {until>0&&<div>{remaining?"Time left for a new code ≈ "+Math.floor(remaining/60)+":"+String(remaining%60).padStart(2,"0"):"Request window ended. Check the expiry in your email."}</div>}
              <button type="submit" formNoValidate value="resend" disabled={busy||cooldown>0}>{cooldown?"Resend in "+cooldown+"s":setup?"Send new password setup code":"Resend email verification code"}</button>
            </div>
          </>}
        </form>
        {!setup&&!creating&&<div className="access-switch">Already approved? <button disabled={busy} onClick={()=>{switchMode(true);setSetup(true);setSent(true)}}>Finish setup</button></div>}
        <div className="access-switch">{creating?"Already registered?":"New investigator?"}{" "}
          <button disabled={busy} onClick={()=>switchMode(!creating)}>{creating?"Sign in":"Request access"}</button>
        </div>
      </section>
    </div>
  </main>;
}
