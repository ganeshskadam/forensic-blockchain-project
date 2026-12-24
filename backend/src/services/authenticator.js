const crypto=require("node:crypto");
const fs=require("node:fs");
const path=require("node:path");
const home=require("node:os").homedir();
const keyPath=path.join(home,".config/forensichain/authenticator.key");
function key(){
  const st=fs.lstatSync(keyPath);
  if(!st.isFile() || st.uid!==process.getuid() || st.mode&0o077 || st.size!==32)
    throw Error("Check authenticator key permissions");
  return fs.readFileSync(keyPath);
}
function seal(id,secret,master=key()){
  const iv=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv("aes-256-gcm",master,iv);
  cipher.setAAD(Buffer.from(String(id)));
  const data=Buffer.concat([cipher.update(secret),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString("base64");
}
function open(id,value,master=key()){
  const bytes=Buffer.from(value,"base64");
  const cipher=crypto.createDecipheriv("aes-256-gcm",master,bytes.subarray(0,12));
  cipher.setAAD(Buffer.from(String(id)));
  cipher.setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]);
}
// RFC 6238, 30 seconds per step, 6 digits.
function token(secret,step){
  const counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac=crypto.createHmac("sha1",secret).update(counter).digest();
  const value=mac.readUInt32BE(mac[19]&15)&0x7fffffff;
  return String(value%1000000).padStart(6,"0");
}
function match(secret,code,last,now=Date.now()){
  if(!/^[0-9]{6}$/.test(code))return null;
  const current=Math.floor(now/30000);
  for(const step of [current,current-1,current+1]){
    if(step>=0 && step>Number(last) && crypto.timingSafeEqual(Buffer.from(token(secret,step)),Buffer.from(code)))return step;
  }
  return null;
}
function base32(secret){
  const bits=Array.from(secret,n=>n.toString(2).padStart(8,"0")).join("");
  return bits.match(/.{5}/g).map(v=>"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[parseInt(v,2)]).join("");
}
function qr(secret,id){
  const QR=require(path.join(home,".local/share/forensichain/node_modules/qrcode-terminal/vendor/QRCode"));
  const image=new QR(-1,0);
  image.addData("otpauth://totp/ForensiChain:User-"+id+"?secret="+base32(secret)+"&issuer=ForensiChain&algorithm=SHA1&digits=6&period=30");
  image.make();
  const width=image.getModuleCount()+8;
  let d="";
  for(let y=0;y<width-8;y++)for(let x=0;x<width-8;x++)
    if(image.isDark(y,x))d+="M"+(x+4)+" "+(y+4)+"h1v1h-1z";
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+width+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="'+d+'"/></svg>';
  return "data:image/svg+xml;base64,"+Buffer.from(svg).toString("base64");
}
const recovery=()=>crypto.randomBytes(12).toString("hex").toUpperCase().match(/.{4}/g).join("-");
const digest=value=>crypto.createHash("sha256").update(value.replace(/[-\s]/g,"").toUpperCase()).digest("hex");
module.exports={keyPath,key,seal,open,token,match,base32,qr,recovery,digest};
