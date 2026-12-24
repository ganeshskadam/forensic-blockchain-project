import EmailChange from "./EmailChange";
import {useState} from "react";
import {ChevronDown,ShieldCheck,RefreshCw} from "lucide-react";
import {Assist} from "./Authenticator";
import {directory,initials} from "./directory.mjs";
import "./Directory.css";

const date=v=>v?new Date(v).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"Not recorded";
const defaults={state:"active",role:"",query:"",sort:"",factor:"",page:1,size:10};

export default function Directory({users,loading,busy,note,revoke,toggle,loadUsers,refresh}){
  const [filters,set]=useState(defaults),[selected,select]=useState(null);
  const {total,current,pages,start,items}=directory(users,filters);
  function change(values){
    select(null);
    set(f=>({...f,page:1,...values}));
  }
  function menu(key,label,options){
    return <select aria-label={label} value={filters[key]} onChange={e=>change({[key]:key==="size"?Number(e.target.value):e.target.value})}>
      {Object.entries(options).map(([v,text])=><option key={v} value={v}>{text}</option>)}
    </select>;
  }
  return <section className="panel fcDirectory" aria-label="Account directory">
    <header><h2>Accounts <small>{loading?"…":total}</small></h2>
      <button className="ghost-button" onClick={refresh} disabled={loading||busy}><RefreshCw size={15}/> Refresh</button></header>
    <div className="fcFilters">
      <input type="search" aria-label="Find user" placeholder="Name, email or #ID" value={filters.query} onChange={e=>change({query:e.target.value})}/>
      {menu("role","Role",{"":"All roles",admin:"Administrator",investigator:"Investigator",legal_staff:"Legal staff",forensic_analyst:"Forensic analyst"})}
      {menu("state","Account state",{"":"All accounts",active:"Active",inactive:"Inactive"})}
      {menu("factor","Authenticator",{"":"All 2FA states",on:"2FA enabled",off:"Without 2FA",required:"Setup required"})}
      {menu("sort","Sort accounts",{"":"Newest accounts",name:"Name A–Z",login:"Latest sign-in"})}
      <button className="ghost-button" onClick={()=>change({...defaults,state:""})}>Clear filters</button>
    </div>
    <p role="status">{note || (loading?"Loading accounts…":!total?"No matching accounts. Clear filters to see everyone.":"Select an account for security history and access controls.")}</p>
    {!loading&&items.map(u=>{
      const id=u.user_id,open=selected===id,admin=u.role==="admin";
      return <article key={id}>
        <button className="fcPerson" aria-expanded={open} onClick={()=>select(open?null:id)}>
          <span className="fcInitials" aria-hidden="true">{initials(u.full_name)}</span>
          <span><strong>{u.full_name}</strong> · #{id}<small>{u.email}</small></span>
          <span className="fcTags"><span className={admin?"fcAdmin":""}>{u.role.replaceAll("_"," ")}</span>
            <span className={u.disabled_at?"fcWarn":"fcGood"}>{u.disabled_at?"Inactive":"Active"}</span>
            <span className={u.has_authenticator?"fcGood":u.mfa_required?"fcWarn":""}>{u.has_authenticator?"2FA enabled":u.mfa_required?"Setup required":"2FA off"}</span>
          </span>
          <span className="fcLast"><small>Last sign-in</small>{date(u.last_login_at)}</span>
          <ChevronDown size={18}/>
        </button>
        {open&&<div className="fcRecord">
          <div><strong>Account details</strong>
            <p>Created · {date(u.created_at)}</p>
            {u.disabled_at&&<p>Deactivated · {date(u.disabled_at)}</p>}
            {admin?<p><ShieldCheck size={16}/> Protected administrator</p>:<>
              {!u.disabled_at&&<EmailChange account={u}/>}
              {u.has_authenticator&&!u.disabled_at&&<Assist account={u} reload={loadUsers}/>}
              {!u.disabled_at&&<button className="ghost-button" disabled={busy} onClick={()=>revoke(u)}>Sign out sessions</button>}
              <button disabled={busy} className={u.disabled_at?"ghost-button":"work-danger"} onClick={()=>toggle(u)}>{u.disabled_at?"Restore":"Deactivate"}</button>
            </>}
          </div>
          <div><strong>Recent security events</strong><small>Latest 10 · Local time</small>
            {!u.security_history?.length&&<p>No recorded events.</p>}
            {u.security_history?.map(e=><div className="fcEntry" key={e.id}>{e.action}
              <small>{date(e.at)} · #{e.actor}{e.target&&e.target!==e.actor?" → #"+e.target:""}</small></div>)}
          </div>
        </div>}
      </article>;
    })}
    {!loading&&total>0&&<footer>
      <span>{start+1}–{start+items.length} of {total}</span>
      {menu("size","Accounts per page",{10:"10 per page",25:"25 per page",50:"50 per page"})}
      <button className="ghost-button" disabled={current===1} onClick={()=>change({page:current-1})}>Previous</button>
      <span>{current} / {pages}</span>
      <button className="ghost-button" disabled={current===pages} onClick={()=>change({page:current+1})}>Next</button>
    </footer>}
  </section>;
}
