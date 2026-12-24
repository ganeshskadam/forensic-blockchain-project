import {useState} from "react";
import axios from "axios";
import api from "../api/axiosClient";

export default function PersonalPDF({step}){
  const [address,email]=useState("");
  const [password,setPassword]=useState("");
  const [busy,wait]=useState(false);
  const [done,finish]=useState(false);
  const [message,note]=useState("");
  async function submit(e){
    e.preventDefault();
    if(busy||done)return;
    const code=new FormData(e.currentTarget).get("otp");
    wait(true);note("");
    try{
      const payload=password?{action:"send",code}:{action:"prepare",email:address.trim(),codes:step.codes,emergency:step.emergency};
      // The login token is still in memory until recovery details are acknowledged.
      const {data}=await axios.post("/auth/authenticator/personal-pdf",payload,{
        baseURL:api.defaults.baseURL,headers:{Authorization:"Bearer "+step.token}});
      if(data.password)setPassword(data.password);
      else {finish(true);note(data.message)}
    }catch(err){note(err.response?.data?.error||"Could not confirm delivery. Save your offline copy.")}
    finally{wait(false)}
  }
  return <details style={{marginTop:16,padding:14,border:"1px solid #407268",borderRadius:12}}>
    <summary>Email encrypted PDF</summary>
    <p>Use a private inbox that only you control. Complete both steps before this screen closes.</p>
    <form onSubmit={submit}>
      <label>Delivery email<input type="text" required name="address" maxLength={150} inputMode="email" autoComplete="off" readOnly={busy||!!password} value={address} onChange={e=>email(e.target.value)}/></label>
      {password&&<>
        <p>Save this PDF password separately now. It will not be emailed or shown again.</p>
        <code style={{userSelect:"all",wordBreak:"break-all"}}>{password}</code>
        {!done&&<>
          <label><input type="checkbox" required/> I saved my PDF password.</label>
          <label>Eight-digit email code<input name="otp" type="text" inputMode="numeric" pattern="[0-9]{8}" autoComplete="one-time-code" required/></label>
        </>}
      </>}
      <div role="status">{message}</div>
      {!done&&<button disabled={busy}>{busy?"Please wait…":password?"Send encrypted PDF":"Verify delivery email"}</button>}
      {password&&!done&&<button className="fcBack" type="button" disabled={busy} onClick={()=>{setPassword("");note("Wait 60 seconds before requesting again. A new request generates a different PDF password.")}}>Change email or request a new code</button>}
    </form>
  </details>;
}
