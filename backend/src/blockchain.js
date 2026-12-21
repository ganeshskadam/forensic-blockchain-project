const { ethers } = require("ethers");
const fs = require("fs");
const path = require("path");

require("dotenv").config({
  path: path.join(__dirname, "../.env")
});

const RPC_URL = process.env.BLOCKCHAIN_RPC_URL;
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;
const PRIVATE_KEY = process.env.PRIVATE_KEY;

const artifactPath = RPC_URL === "http://127.0.0.1:18545"
  ? path.join(__dirname, "../../runtime/state/contract.json")
  : path.join(
  __dirname,
  "../../blockchain/ignition/deployments/chain-31337/artifacts/EvidenceRegistrationModule#EvidenceRegistration.json"
);

const artifact = JSON.parse(
  fs.readFileSync(artifactPath, "utf8")
);

const provider = new ethers.JsonRpcProvider(RPC_URL);
provider.pollingInterval = 300;

// Account #0 signer
const baseWallet = new ethers.Wallet(
  PRIVATE_KEY,
  provider
);

// Nonces are managed by the transaction service
const wallet = baseWallet;

// Contract connected to signer — can read AND write
const contract = new ethers.Contract(
  CONTRACT_ADDRESS,
  artifact.abi,
  wallet
);

module.exports = {
  provider,
  wallet,
  contract
};
