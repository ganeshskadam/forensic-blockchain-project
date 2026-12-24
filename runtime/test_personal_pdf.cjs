const test=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const {spawnSync}=require("node:child_process");
const path=require("node:path");
const events=[];
require.cache[require.resolve("../backend/src/db")]={loaded:true,exports:{query:async(sql,args)=>{
  if(sql.includes("workspace_events"))events.push(args);
  return {rowCount:1};
}}};
const mail=require("../backend/src/services/personalMail");
const example=()=>({token:crypto.randomBytes(20).toString("hex"),codes:Array.from({length:8},()=>crypto.randomBytes(12).toString("hex")),emergency:"FC-"+crypto.randomBytes(20).toString("hex")});
const inbox=[];
const endpoint=mail.handlers(async data=>inbox.push(data));
async function request(user,token,body){
  const res={statusCode:200,set(){return this},status(n){this.statusCode=n;return this},json(data){this.data=data}};
  await endpoint({user,headers:{authorization:"Bearer "+token},body},res);
  return res;
}
const user={user_id:3,role:"admin",session_version:4};
test("delivery requires the issuing admin, original set, verified destination and one-time code",async()=>{
  const data=example(),email="test@example.org";
  mail.offer(data,3);
  const prepare={action:"prepare",codes:data.codes,emergency:data.emergency,email};
  assert.equal((await request({...user,user_id:9},data.token,prepare)).statusCode,403);
  assert.equal((await request(user,"stale",prepare)).statusCode,403);
  assert.equal((await request(user,data.token,{...prepare,codes:[]})).statusCode,400);
  const r=await request(user,data.token,prepare);
  assert.match(r.data.password,/^[0-9a-f]{32}$/);
  assert.equal(inbox.length,1);
  const send={action:"send",code:inbox[0].code,email:"different@example.org"};
  assert.equal((await request(user,data.token,{...send,code:"invalid"})).statusCode,400);
  assert.equal((await request(user,data.token,send)).statusCode,200);
  assert.equal((await request(user,data.token,send)).statusCode,403);
  assert.equal(inbox.length,2);
  assert.equal(inbox[1].email,email);
  const pdf=Buffer.from(inbox[1].pdf,"base64");
  assert.ok(pdf.includes("/AESV3")&&pdf.includes("/Encrypt "));
  for(const v of [data.emergency,...data.codes,r.data.password]){
    assert.ok(!pdf.includes(v));
    assert.ok(!JSON.stringify(events).includes(v));
    assert.ok(!JSON.stringify(inbox).includes(v));
  }
  const check=spawnSync("python3",["-c",`
import io,sys,json,base64,tempfile
from unittest.mock import patch,MagicMock
from pathlib import Path
import gmail
from email import policy,message_from_bytes
with tempfile.TemporaryDirectory() as tmp:
    gmail.config=Path(tmp)/"gmail.json"
    gmail.config.write_text(json.dumps(["test@example.org","mock"]))
    gmail.config.chmod(0o600)
    smtp=MagicMock()
    for payload in json.load(sys.stdin):
        with patch.object(gmail,"connect",return_value=smtp),patch("sys.stdin",io.StringIO(json.dumps(payload))):
            gmail.send()
        raw=smtp.__enter__.return_value.send_message.call_args.args[0].as_bytes()
        msg=message_from_bytes(raw,policy=policy.default)
        html=msg.get_body(preferencelist=("html",)).get_content()
        if "pdf" in payload:
            part=next(msg.iter_attachments())
            assert part.get_content_type()=="application/pdf"
            assert part.get_payload(decode=True)==base64.b64decode(payload["pdf"])
            assert "Your encrypted recovery document" in html
        else:
            assert payload["code"] in html and "Confirm your recovery inbox" in html
`],{cwd:__dirname,input:JSON.stringify(inbox)});
  assert.equal(check.status,0,check.stderr.toString());
});
test("five incorrect codes close delivery",async()=>{
  const d=example();
  mail.offer(d,3);
  await request(user,d.token,{...d,action:"prepare",email:"test@example.org"});
  const code=inbox.at(-1).code;
  for(let i=0;i<5;i++)await request(user,d.token,{action:"send",code:"bad"});
  assert.equal((await request(user,d.token,{action:"send",code})).statusCode,400);
});
