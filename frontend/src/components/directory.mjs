export function initials(name){
  const words=(name||"").trim().split(/\s+/);
  return ([...words[0]][0]||"?").toUpperCase()+(words.length>1?[...words.at(-1)][0].toUpperCase():"");
}
export function directory(users,{query="",role="",state="",factor="",sort="",page=1,size=10}={}){
  const term=query.trim().toLowerCase();
  const rows=users.filter(u=>
    (!role||u.role===role)&&(!state||!!u.disabled_at===(state==="inactive"))&&
    (!factor||(factor==="required"?u.mfa_required&&!u.has_authenticator:!!u.has_authenticator===(factor==="on")))&&
    (/^#\d+$/.test(term)?String(u.user_id)===term.slice(1):[u.full_name,u.email,u.user_id].join(" ").toLowerCase().includes(term)));
  if(sort==="name")rows.sort((a,b)=>a.full_name.localeCompare(b.full_name));
  if(sort==="login")rows.sort((a,b)=>(Date.parse(b.last_login_at)||0)-(Date.parse(a.last_login_at)||0));
  const pages=Math.max(1,Math.ceil(rows.length/size)),current=Math.max(1,Math.min(page,pages)),start=(current-1)*size;
  return {total:rows.length,current,pages,start,items:rows.slice(start,start+size)};
}
