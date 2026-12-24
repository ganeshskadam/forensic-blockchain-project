import {Menu} from "lucide-react";
import {useAuth} from "../auth/AuthContext";
import QuickFind from "./QuickFind";
export default function Topbar({openMenu}){
  const {user}=useAuth();
  return <header className="topbar">
    {openMenu&&<button className="close10" aria-label="Open navigation" onClick={openMenu}><Menu/></button>}
    <QuickFind/>
    <div className="signed10"><i/> {user?.role==="admin"?"Administrator":"Investigator"}</div>
  </header>
}
