import {useRef,useState} from "react";
import {Mail} from "lucide-react";
import api from "../api/axiosClient";
import {useAuth} from "../auth/AuthContext";

export default function EmailChange({account}){
  const {logoutUser}=useAuth();
  const dialog=useRef(null);
  const [step,set]=useState("request"),[note,say]=useState(""),[busy,wait]=useState(false);
  const confirm=step==="confirm";
  async function submit(e){
    e.preventDefault();
    if(busy)return;
    const form=e.currentTarget,body=Object.fromEntries(new FormData(form));
    wait(true);say("");
    try{
      const {data}=await api.post("/auth/email-change",{...body,op:step,...(account?{target:account.user_id,version:account.session_version,checked:body.checked==="on"}:{})});
      if(data.changed){
        form.reset();dialog.current.close();
        logoutUser();
        window.alert("Email changed. Sign in with your new address. "+(data.warning||""));
        window.location.replace("/login");return;
      }
      if(account){
        form.reset();set("sent");
        say("The employee has five minutes to sign in with their existing account and select Change email → Enter code. Never ask for the code.");
      }else{
        set("confirm");say("Check the new inbox. The eight-digit code expires in five minutes.");
      }
    }catch(err){say(err.response?.data?.error||"Request interrupted. Check your account before retrying.")}
    finally{wait(false)}
  }
  return <><button type="button" className={account?"ghost-button":"key-btn"} onClick={()=>{set("request");say("");dialog.current.showModal()}}><Mail size={16}/> Change email</button>
    <dialog className="rc-dialog" ref={dialog} aria-label="Change email" onCancel={e=>{if(busy)e.preventDefault()}} onClose={e=>e.target.querySelector("form").reset()}>
      <form onSubmit={submit}>
        <h2>Change sign-in email</h2>
        {account&&<strong>{account.full_name} · #{account.user_id}</strong>}
        {step!=="sent"&&<>
          <p>Confirmation signs out all sessions for this account. The password and 2FA stay unchanged.</p>
          <label>New email<input name="email" type="email" autoComplete="off" maxLength={150} required/></label>
          {confirm?<label>Code from new inbox<input key="otp" name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{8}" required/></label>:<>
            {account&&<><label>Reason<input required minLength={5} maxLength={200} name="reason"/></label>
              <label><input type="checkbox" name="checked" required/> I verified this employee in person</label></>}
            <label>Your current password<input name="password" required type="password" autoComplete="current-password"/></label>
            <label>Your authenticator code {account?"":"if enabled"}<input name="factor" required={!!account} inputMode="numeric" pattern="[0-9]{6}" autoComplete="off"/></label>
          </>}
          {!account&&<button type="button" className="ghost-button" disabled={busy} onClick={()=>{say("");set(confirm?"request":"confirm")}}>{confirm?"Request new code":"Enter code"}</button>}
        </>}
        <p role="status">{note}</p>
        <button type="button" className="ghost-button" disabled={busy} onClick={()=>dialog.current.close()}>Close</button>
        {step!=="sent"&&<button className="primary-button" disabled={busy}>{busy?"Please wait…":confirm?"Confirm and sign out":"Send code"}</button>}
      </form>
    </dialog></>;
}
