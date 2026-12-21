const fs=require("node:fs"), os=require("node:os"), path=require("node:path");
const {spawn}=require("node:child_process");
const assert=require("node:assert/strict");
const {ethers}=require("../backend/node_modules/ethers");
const root=path.resolve(__dirname,"..");
const work=fs.mkdtempSync(path.join(os.tmpdir(),"forensic-ledger-test-"));
const wallet=ethers.Wallet.createRandom();
const address=ethers.getCreateAddress({from:wallet.address,nonce:0});
const url="http://127.0.0.1:18545";
let child;
fs.mkdirSync(path.join(work,"backend"),{recursive:true});
fs.mkdirSync(path.join(work,"runtime/state"),{recursive:true});
fs.mkdirSync(path.join(work,"blockchain/contracts"),{recursive:true});
fs.copyFileSync(path.join(root,"blockchain/contracts/EvidenceRegistration.sol"),path.join(work,"blockchain/contracts/EvidenceRegistration.sol"));
fs.writeFileSync(path.join(work,"backend/.env"),`PRIVATE_KEY=${wallet.privateKey}\nCONTRACT_ADDRESS=${address}\nBLOCKCHAIN_RPC_URL=${url}\n`,{mode:0o600});
const ready=path.join(work,"runtime/state/ready");
async function start(){
 fs.rmSync(ready,{force:true});
 child=spawn(process.execPath,[path.join(root,"runtime/ledger.cjs")],{cwd:work,stdio:"inherit"});
 for(let i=0;i<60;i++){
   if(child.exitCode!==null) throw Error("Ledger exited");
   if(fs.existsSync(ready))return;
   await new Promise(r=>setTimeout(r,500));
 }
 throw Error("Startup timeout");
}
async function stop(){
 if(child && child.exitCode===null){
  const ended=new Promise(r=>child.once("exit",r));
  child.kill("SIGTERM"); await ended;
 }
}
async function run(){
 await start();
 let provider=new ethers.JsonRpcProvider(url);
 provider.pollingInterval=250;
 const abi=JSON.parse(fs.readFileSync(path.join(work,"runtime/state/contract.json"))).abi;
 let c=new ethers.Contract(address,abi,wallet.connect(provider));
 const digest="a".repeat(64);
 const tx=await c.registerEvidence("sample",digest,"pending",0);
 const receipt=await tx.wait();
 const tx2=await c.registerCustodyEvent("sample","collected","0x"+"b".repeat(64));
 const receipt2=await tx2.wait();
 await assert.rejects(c.registerEvidence("sample",digest,"pending",0));
 provider.destroy();
 await stop();
 await start();
 provider=new ethers.JsonRpcProvider(url);
 c=new ethers.Contract(address,abi,provider);
 assert.equal((await c.getEvidence("sample"))[0],digest);
 assert.equal(await c.verifyEvidence("sample","f".repeat(64)),false);
 assert.equal(Number(await c.getCustodyEventCount("sample")),1);
 assert.equal((await provider.getTransactionReceipt(tx.hash)).blockHash,receipt.blockHash);
 assert.equal((await provider.getTransactionReceipt(tx2.hash)).blockHash,receipt2.blockHash);
 provider.destroy();
 console.log("PASS: registration, duplicate rejection, tamper check, custody and receipts across restart");
}
run().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{await stop();fs.rmSync(work,{recursive:true,force:true})});
