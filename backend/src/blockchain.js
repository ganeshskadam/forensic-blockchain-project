const { ethers } = require("ethers");
const fs = require("fs");
const path = require("path");

require("dotenv").config({
  path: path.join(__dirname, "../.env")
});

const RPC_URL = process.env.BLOCKCHAIN_RPC_URL;
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;
const PRIVATE_KEY = process.env.PRIVATE_KEY;

const artifactPath = path.join(
  __dirname,
  "../../blockchain/ignition/deployments/chain-31337/artifacts/EvidenceRegistrationModule#EvidenceRegistration.json"
);

const artifact = JSON.parse(
  fs.readFileSync(artifactPath, "utf8")
);

const provider = new ethers.JsonRpcProvider(RPC_URL);

// Account #0 signer
const baseWallet = new ethers.Wallet(
  PRIVATE_KEY,
  provider
);

// Manage transaction nonces automatically
const wallet = new ethers.NonceManager(
  baseWallet
);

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
