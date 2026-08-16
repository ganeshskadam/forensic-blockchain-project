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
   it("should register a custody event", async function () {
    await evidenceContract.registerEvidence(
      "EV006",
      "hash006",
      "authentic",
      99
    );

    const eventHash = ethers.keccak256(
      ethers.toUtf8Bytes("EV006:examined:initial review")
    );

    await evidenceContract.registerCustodyEvent(
      "EV006",
      "examined",
      eventHash
    );

    const count =
      await evidenceContract.getCustodyEventCount("EV006");

    expect(count).to.equal(1n);
  });

  it("should retrieve custody event details", async function () {
    await evidenceContract.registerEvidence(
      "EV007",
      "hash007",
      "authentic",
      98
    );

    const eventHash = ethers.keccak256(
      ethers.toUtf8Bytes("EV007:transferred:admin review")
    );

    await evidenceContract.registerCustodyEvent(
      "EV007",
      "transferred",
      eventHash
    );

    const event =
      await evidenceContract.getCustodyEvent("EV007", 0);

    expect(event.action).to.equal("transferred");
    expect(event.performedBy).to.equal(
      (await ethers.getSigners())[0].address
    );
    expect(event.eventHash).to.equal(eventHash);
  });

  it("should track multiple custody events", async function () {
    await evidenceContract.registerEvidence(
      "EV008",
      "hash008",
      "authentic",
      97
    );

    const hash1 = ethers.keccak256(
      ethers.toUtf8Bytes("EV008:collected")
    );

    const hash2 = ethers.keccak256(
      ethers.toUtf8Bytes("EV008:examined")
    );

    await evidenceContract.registerCustodyEvent(
      "EV008",
      "collected",
      hash1
    );

    await evidenceContract.registerCustodyEvent(
      "EV008",
      "examined",
      hash2
    );

    const count =
      await evidenceContract.getCustodyEventCount("EV008");

    expect(count).to.equal(2n);
  });

  it("should reject custody event for unknown evidence", async function () {
    const eventHash = ethers.keccak256(
      ethers.toUtf8Bytes("unknown evidence")
    );

    await expect(
      evidenceContract.registerCustodyEvent(
        "EV999",
        "examined",
        eventHash
      )
    ).to.be.revertedWith("Evidence not found");
  });

});
