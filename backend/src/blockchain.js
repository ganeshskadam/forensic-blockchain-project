const { ethers } = require("ethers");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const RPC_URL = process.env.BLOCKCHAIN_RPC_URL;
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;

const artifactPath = path.join(
  __dirname,
  "../../blockchain/ignition/deployments/chain-31337/artifacts/EvidenceRegistrationModule#EvidenceRegistration.json"
);

const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));

const provider = new ethers.JsonRpcProvider(RPC_URL);

const contract = new ethers.Contract(
  CONTRACT_ADDRESS,
  artifact.abi,
  provider
);

module.exports = {
  provider,
  contract
};
