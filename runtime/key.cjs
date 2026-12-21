const fs=require("node:fs");
const {ethers}=require("../backend/node_modules/ethers");
const w=ethers.Wallet.createRandom();
const address=ethers.getCreateAddress({from:w.address,nonce:0});
fs.appendFileSync("backend/.env","PRIVATE_KEY="+w.privateKey+"\nCONTRACT_ADDRESS="+address+"\n");
