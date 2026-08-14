import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.create();

describe("EvidenceRegistration", function () {
  let evidenceContract: any;

  beforeEach(async function () {
    evidenceContract = await ethers.deployContract("EvidenceRegistration");
  });

  it("should register new evidence", async function () {
    await evidenceContract.registerEvidence(
      "EV001",
      "abc123hash",
      "authentic",
      95
    );

    const evidence = await evidenceContract.getEvidence("EV001");

    expect(evidence.sha256Hash).to.equal("abc123hash");
    expect(evidence.aiResult).to.equal("authentic");
    expect(evidence.aiConfidence).to.equal(95n);
  });

  it("should not allow duplicate evidence ID", async function () {
    await evidenceContract.registerEvidence(
      "EV001",
      "abc123hash",
      "authentic",
      95
    );

    await expect(
      evidenceContract.registerEvidence(
        "EV001",
        "differenthash",
        "authentic",
        90
      )
    ).to.be.revertedWith("Evidence already registered");
  });

  it("should verify matching hash correctly", async function () {
    await evidenceContract.registerEvidence(
      "EV002",
      "hash456",
      "authentic",
      88
    );

    const result = await evidenceContract.verifyEvidence(
      "EV002",
      "hash456"
    );

    expect(result).to.equal(true);
  });

  it("should detect mismatched hash (tampered evidence)", async function () {
    await evidenceContract.registerEvidence(
      "EV003",
      "hash789",
      "authentic",
      92
    );

    const result = await evidenceContract.verifyEvidence(
      "EV003",
      "tamperedhash"
    );

    expect(result).to.equal(false);
  });

  it("should track total evidence count", async function () {
    await evidenceContract.registerEvidence(
      "EV004",
      "hashA",
      "authentic",
      90
    );

    await evidenceContract.registerEvidence(
      "EV005",
      "hashB",
      "authentic",
      85
    );

    const count = await evidenceContract.getTotalEvidenceCount();

    expect(count).to.equal(2n);
  });
});
