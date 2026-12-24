const a=require("../backend/src/services/authenticator");
const fs=require("node:fs");
const crypto=require("node:crypto");
const folder=require("node:path").dirname(a.keyPath);
fs.mkdirSync(folder,{recursive:true,mode:0o700});
const st=fs.lstatSync(folder);
if(!st.isDirectory() || st.uid!==process.getuid() || st.mode&0o077)throw Error("Private config directory required");
a.qr(crypto.randomBytes(20),1);
if(!fs.existsSync(a.keyPath)){
  if(!process.argv.includes("--initial-install"))throw Error("Missing key. Restore your original key first.");
  fs.writeFileSync(a.keyPath,crypto.randomBytes(32),{mode:0o600,flag:"wx"});
}
a.key();
console.log("QR generator and local key ready. Keep a separate secure backup of "+a.keyPath);
