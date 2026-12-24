const crypto=require("node:crypto");
const path=require("node:path");
const fs=require("node:fs");

module.exports=async function render(id,emergency,codes,password){
  if(!/^[a-f0-9]{32}$/.test(password))throw Error("Missing PDF secret");
  const PDF=require("../../../runtime/node_modules/pdfkit");
  const doc=new PDF({size:"A4",margin:0,pdfVersion:"1.7ext3",userPassword:password,
    ownerPassword:crypto.randomBytes(32).toString("hex"),permissions:{printing:"highResolution"},
    info:{Title:"ForensiChain | Private recovery",Author:"ForensiChain"}});
  const out=[];
  const ready=new Promise((ok,fail)=>{
    doc.on("data",p=>out.push(p));
    doc.on("error",fail);
    doc.on("end",()=>ok(Buffer.concat(out)));
  });
  const ink="#102936",green="#006a56",muted="#425e68";
  function text(t,x,y,size,color=ink,font="Helvetica"){
    doc.font(font).fillColor(color).fontSize(size).text(t,x,y,{lineBreak:false});
  }
  doc.rect(0,0,596,92).fill("#071b25");
  const logo=path.resolve(__dirname,"../../../frontend/public/forensichain.png");
  if(fs.existsSync(logo))doc.image(logo,36,23,{width:46});
  text("ForensiChain",92,35,21,"#63e8c2","Helvetica-Bold");
  text("PRIVATE   /   ADMINISTRATOR",385,41,10,"#eaf6f6","Helvetica-Bold");
  text("Account recovery",40,121,27,ink,"Helvetica-Bold");
  text("Administrator #"+id+"    /    Issued "+new Date().toISOString().slice(0,16).replace("T"," ")+" UTC",41,160,11,muted);
  text("01    PERSONAL OFFLINE KEY",41,209,11,green,"Helvetica-Bold");
  doc.roundedRect(40,231,515,50,7).fill("#e4f7f0");
  text(emergency,54,249,14,ink,"Courier-Bold");
  text("Use this key if your phone and recovery codes are unavailable.",41,296,12,muted);
  text("02    SINGLE-USE RECOVERY CODES",41,345,11,green,"Helvetica-Bold");
  codes.forEach((code,i)=>{
    const y=374+i*29;
    if(i%2===0)doc.rect(40,y-6,515,28).fill("#eff5f6");
    text(String(i+1).padStart(2,"0"),55,y,11,muted);
    text(code,102,y-1,14,ink,"Courier-Bold");
  });
  text("Replacing a lost phone",41,633,16,ink,"Helvetica-Bold");
  ["Sign in with your account password. Enter one recovery code or your personal",
   "offline key when prompted for the authenticator. Scan the new QR code and",
   "confirm your new phone. After replacement, discard this entire set."].forEach((v,i)=>text(v,41,662+17*i,12,muted));
  doc.rect(40,743,515,1).fill("#b5cecd");
  text("Keep your PDF password separate. Never share this document or its contents.",41,761,11,green,"Helvetica-Bold");
  doc.end();
  return ready;
};
