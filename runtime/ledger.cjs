const fs = require("node:fs");
const ganache = require("ganache");
const solc = require("solc");
const { ethers } = require("../backend/node_modules/ethers");
const state = "runtime/state";
const rpc = "http://127.0.0.1:18545";
const marker = state+"/deployment.json";
const first = !fs.existsSync(marker);
const env = require("../backend/node_modules/dotenv").parse(fs.readFileSync("backend/.env"));
const key = env.PRIVATE_KEY;
const account = new ethers.Wallet(key);
const address = ethers.getCreateAddress({from:account.address,nonce:0});
if (env.BLOCKCHAIN_RPC_URL !== rpc || env.CONTRACT_ADDRESS !== address) throw Error("Unexpected demo settings");
if (!first && !fs.existsSync(state+"/db/CURRENT")) throw Error("Ledger missing. Restore the demo backup.");
const server = ganache.server({
  chain:{chainId:31337,networkId:31337,hardfork:"shanghai"},
  wallet:{accounts:[{secretKey:key,balance:"0x3635c9adc5dea00000"}],lock:true},
  database:{dbPath:state+"/db"},logging:{quiet:true}
});
async function main(){
  const name="EvidenceRegistration.sol";
  const input={language:"Solidity",sources:{[name]:{content:fs.readFileSync("blockchain/contracts/"+name,"utf8")}},
    settings:{evmVersion:"shanghai",outputSelection:{"*":{"*":["abi","evm.bytecode.object","evm.deployedBytecode.object"]}}}};
  const compilation=JSON.parse(solc.compile(JSON.stringify(input)));
  if(!compilation.contracts) throw Error(JSON.stringify(compilation.errors));
  const {abi,evm}=compilation.contracts[name].EvidenceRegistration;
  await server.listen(18545,"127.0.0.1");
  const p=new ethers.JsonRpcProvider(rpc);
  p.pollingInterval=300;
  const signer=account.connect(p);
  const genesis=(await p.getBlock(0)).hash;
  const code="0x"+evm.deployedBytecode.object;
  let record;
  if(first){
    if(await p.getBlockNumber() !== 0) throw Error("Unidentified nonempty ledger");
    const factory=new ethers.ContractFactory(abi,"0x"+evm.bytecode.object,signer);
    const instance=await factory.deploy();
    const receipt=await instance.deploymentTransaction().wait();
    record={genesis,address,tx:receipt.hash,block:receipt.blockHash};
    fs.writeFileSync(marker,JSON.stringify(record),{flag:"wx"});
  } else record=JSON.parse(fs.readFileSync(marker));
  const receipt=await p.getTransactionReceipt(record.tx);
  const contract=new ethers.Contract(address,abi,p);
  if(record.genesis!==genesis || record.address!==address || receipt?.status!==1 ||
    receipt.blockHash!==record.block || receipt.contractAddress!==address ||
    (await p.send("eth_getCode",[address,"latest"]))!==code ||
    (await contract.owner())!==account.address) throw Error("Deployment verification failed");
  const file=state+"/contract.json";
  fs.writeFileSync(file+".tmp",JSON.stringify({abi,contractName:"EvidenceRegistration",deployedBytecode:code}));
  fs.renameSync(file+".tmp",file);
  fs.writeFileSync(state+"/ready",String(process.pid));
  console.log("Deployment receipt, genesis, runtime and owner verified.");
}
let closing=false;
async function stop(){
  if(closing) return;
  closing=true;
  await server.close();
  process.exit(0);
}
process.on("SIGTERM",stop);
process.on("SIGINT",stop);
main().catch(e=>{console.error(e.message);process.exit(1);});
