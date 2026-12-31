import {Menu,Sun,Moon} from "lucide-react";
import {useAuth} from "../auth/AuthContext";
import QuickFind from "./QuickFind";
export default function Topbar({openMenu,light,appearance}){
  const {user}=useAuth();
  return <header className="topbar">
    {openMenu&&<button className="close10" aria-label="Open navigation" onClick={openMenu}><Menu/></button>}
    <QuickFind/>
    <button type="button" className="theme12" onClick={appearance} title={light?"Dark workspace":"Light workspace"}
      aria-label={light?"Dark workspace":"Light workspace"}>{light?<Moon size={18}/>:<Sun size={18}/>}</button>
    <div className="signed10"><i/> {user?.role==="admin"?"Administrator":"Investigator"}</div>
  </header>
}
