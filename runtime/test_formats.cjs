// Synthetic files only. The handler and converter are real, the database is mocked.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {execFileSync}=require("node:child_process");
const dir=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"formats-"));
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
let record,logged;
for(const [name,exports] of Object.entries({
  "utils/evidencePath":{safeEvidencePath:p=>p},
  db:{query:async sql=>sql.startsWith("SELECT")?{rows:[record]}:{rowCount:++logged}}
}))require.cache[require.resolve("../backend/src/"+name)]={loaded:true,exports};
const {preview,history}=require("../backend/src/services/preview");
async function request(file,page="1",status=200){
  const raw=fs.readFileSync(file);
  record={case_id:1,file_name:path.basename(file),file_size_bytes:raw.length,storage_path:file,
    sha256_hash:crypto.createHash("sha256").update(raw).digest("hex")};
  logged=0;
  const res={code:200,set(){},status(n){this.code=n;return this},json(data){this.data=data},sendStatus(n){this.code=n}};
  await preview({params:{id:"sample"},query:{page},user:{user_id:42,session_version:1}},res);
  assert.equal(res.code,status,res.data?.error);
  assert.equal(logged,status===200?1:0);
  assert.deepEqual(fs.readFileSync(file),raw);
  return res.data;
}
const groups={
  "image/jpeg":"jpg jpeg png webp heic heif pdf",
  "audio/mpeg":"wav mp3 m4a aac flac ogg opus",
  "video/mp4":"mp4 mov",
  "text/plain":"txt log csv json docx xlsx pptx"
};
for(const [mime,list] of Object.entries(groups))for(const ext of list.split(" "))test("Preview ."+ext,async()=>{
  const file=path.join(dir,"sample."+ext);
  if(mime.startsWith("audio")||mime.startsWith("video")){
    execFileSync("ffmpeg",["-v","error","-f","lavfi","-i",mime.startsWith("audio")?"sine=frequency=440":"color=blue:s=160x100","-t","1",file]);
  }else if(mime==="image/jpeg"||ext.endsWith("x")){
    execFileSync(path.resolve("forensic-ai/bin/python3"),["-I","-c",`
import sys,zipfile
from PIL import Image
ext,file=sys.argv[1:]
if ext.endswith("x"):
    part={"docx":"word/document.xml","pptx":"ppt/slides/slide1.xml","xlsx":"xl/worksheets/sheet1.xml"}[ext]
    with zipfile.ZipFile(file,"w") as z:
        z.writestr(part,'<sheet><row><c t="inlineStr"><is><t>Sample</t></is></c></row></sheet>' if ext=="xlsx" else '<doc><p><t>Sample</t></p></doc>')
else:
    im=Image.new("RGB",(256,256),"blue")
    if ext in ("heic","heif"):
        import pillow_heif
        pillow_heif.register_heif_opener()
        im.save(file,"HEIF")
    elif ext=="pdf":
        im.save(file,save_all=True,append_images=[Image.new("RGB",im.size,"red")])
    else:
        im.save(file)
`,ext,file]);
  }else fs.writeFileSync(file,'"Sample"');
  const data=await request(file);
  assert.equal(data.mime,mime);
  assert.match(data.label,/User 42/);
  if(mime==="text/plain")assert.match(data.content,/Sample/);
  else{
    const bytes=Buffer.from(data.content,"base64");
    assert.notDeepEqual(bytes,fs.readFileSync(file));
    const out=file+".preview";
    fs.writeFileSync(out,bytes);
    execFileSync("ffmpeg",["-v","error","-xerror","-i",out,"-f","null","-"]);
  }
  if(ext==="pdf"){
    assert.equal(data.pages,2);
    const next=await request(file,"2");
    assert.equal(next.page,2);
    assert.notEqual(next.content,data.content);
    await request(file,"0",400);
    await request(file,"3",415);
  }
});
test("Corrupt audio withheld",async()=>{
  const file=path.join(dir,"bad.mp3");
  fs.writeFileSync(file,"corrupt");
  await request(file,"1",415);
});
test("Investigator cannot read admin history",async()=>{
  assert.equal(await history({user:{role:"investigator"}},{set(){},sendStatus:n=>n}),403);
});
