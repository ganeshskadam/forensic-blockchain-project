const db=require("../db");
const actions={
  "requested email change":"access",
  "changed email":"access",
  "email notification failed":"access",
  "signed in with password":"access",
  "authenticator temporarily locked":"alert",
  "authenticator verification failed":"alert",
  "started personal offline key recovery":"recovery",
  "started authenticator recovery":"recovery",
  "issued authenticator recovery code":"recovery",
  "replaced authenticator":"recovery",
  "enabled authenticator":"access",
  "authenticator verified":"access",
  "created personal offline key":"recovery",
  "replaced personal offline key":"recovery",
  "requested encrypted personal recovery PDF":"recovery",
  "mail server accepted encrypted personal recovery PDF":"recovery",
  "changed password":"access",
  "signed out all sessions":"access",
  "deactivated":"access",
  "restored":"access"
};
// Single PostgreSQL snapshot. Expose status flags only, never the recovery material.
module.exports=async function overview(req,res){
  res.set("Cache-Control","private, no-store");
  if(req.user?.role!=="admin")return res.status(403).json({error:"Administrator required."});
  try{
    const {rows:[row]}=await db.query(`
      SELECT now() AS checked,
        (SELECT coalesce(sum(failures),0)::int FROM sign_in_failures_hourly
          WHERE bucket BETWEEN (date_trunc('hour',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') - interval '23 hours'
            AND now()) AS passwords,
        (SELECT count(*)::int FROM workspace_events
          WHERE action=ANY($2::text[]) AND occurred_at BETWEEN now()-interval '24 hours' AND now()) AS failed_factors,
        (SELECT coalesce(json_agg(a ORDER BY a.user_id),'[]'::json) FROM (
          SELECT user_id,full_name,role,disabled_at IS NULL AS active,
            mfa_secret IS NOT NULL AS enabled,mfa_required AS required,
            CASE WHEN disabled_at IS NULL AND mfa_until>now() THEN mfa_until END AS locked_until,
            CASE WHEN disabled_at IS NULL AND role<>'admin' AND mfa_reset IS NOT NULL
              AND mfa_reset_until>now() THEN mfa_reset_until END AS recovery_until
          FROM users) a) AS accounts,
        (SELECT coalesce(json_agg(e ORDER BY e.event_id DESC),'[]'::json) FROM (
          SELECT event_id,occurred_at,action,actor_id,target_id FROM workspace_events
          WHERE action=ANY($1::text[]) ORDER BY event_id DESC LIMIT 100) e) AS events`,
      [Object.keys(actions),Object.keys(actions).filter(k=>actions[k]==="alert")]);
    const accounts=row.accounts.map(({user_id,full_name,role,active,enabled,required,locked_until,recovery_until})=>
      ({user_id,full_name,role,active,enabled,required,locked_until,recovery_until}));
    const events=row.events.filter(e=>Object.hasOwn(actions,e.action)).map(({event_id,occurred_at,action,actor_id,target_id})=>
      ({event_id,occurred_at,action,actor_id,target_id,category:actions[action]}));
    return res.json({checked:row.checked,passwords:row.passwords,failed_factors:row.failed_factors,accounts,events});
  }catch{return res.status(503).json({error:"Security data unavailable. Check the database and refresh."})}
};

module.exports.eventNames=Object.freeze(Object.keys(actions));
