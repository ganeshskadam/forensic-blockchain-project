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

    const count =
      await evidenceContract.getTotalEvidenceCount();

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

  it("should set deployer as owner", async function () {
    const [owner] = await ethers.getSigners();

    expect(
      await evidenceContract.owner()
    ).to.equal(owner.address);
  });

  it("should authorize deployer by default", async function () {
    const [owner] = await ethers.getSigners();

    expect(
      await evidenceContract.authorizedWriters(
        owner.address
      )
    ).to.equal(true);
  });

  it("should reject unauthorized evidence registration", async function () {
    const [, unauthorizedUser] =
      await ethers.getSigners();

    const unauthorizedContract =
      evidenceContract.connect(
        unauthorizedUser
      );

    await expect(
      unauthorizedContract.registerEvidence(
        "AUTH-TEST-001",
        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "pending",
        0
      )
    ).to.be.revertedWith(
      "Not authorized to write"
    );
  });

  it("should reject unauthorized custody registration", async function () {
    const [, unauthorizedUser] =
      await ethers.getSigners();

    const unauthorizedContract =
      evidenceContract.connect(
        unauthorizedUser
      );

    const eventHash =
      ethers.keccak256(
        ethers.toUtf8Bytes(
          "unauthorized custody event"
        )
      );

    await expect(
      unauthorizedContract.registerCustodyEvent(
        "UNKNOWN",
        "examined",
        eventHash
      )
    ).to.be.revertedWith(
      "Not authorized to write"
    );
  });

  it("should allow owner to authorize a writer", async function () {
    const [owner, writer] =
      await ethers.getSigners();

    await evidenceContract
      .connect(owner)
      .authorizeWriter(writer.address);

    expect(
      await evidenceContract.authorizedWriters(
        writer.address
      )
    ).to.equal(true);
  });

  it("should allow authorized writer to register evidence", async function () {
    const [owner, writer] =
      await ethers.getSigners();

    await evidenceContract
      .connect(owner)
      .authorizeWriter(writer.address);

    await expect(
      evidenceContract
        .connect(writer)
        .registerEvidence(
          "AUTH-TEST-002",
          "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          "pending",
          0
        )
    ).to.not.be.revert(ethers);
  });

  it("should allow authorized writer to register custody event", async function () {
    const [owner, writer] =
      await ethers.getSigners();

    await evidenceContract
      .connect(owner)
      .authorizeWriter(writer.address);

    await evidenceContract
      .connect(writer)
      .registerEvidence(
        "AUTH-TEST-003",
        "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        "pending",
        0
      );

    const eventHash =
      ethers.keccak256(
        ethers.toUtf8Bytes(
          "AUTH-TEST-003:examined"
        )
      );

    await expect(
      evidenceContract
        .connect(writer)
        .registerCustodyEvent(
          "AUTH-TEST-003",
          "examined",
          eventHash
        )
    ).to.not.be.revert(ethers);
  });

  it("should allow owner to revoke a writer", async function () {
    const [owner, writer] =
      await ethers.getSigners();

    await evidenceContract
      .connect(owner)
      .authorizeWriter(writer.address);

    expect(
      await evidenceContract.authorizedWriters(
        writer.address
      )
    ).to.equal(true);

    await evidenceContract
      .connect(owner)
      .revokeWriter(writer.address);

    expect(
      await evidenceContract.authorizedWriters(
        writer.address
      )
    ).to.equal(false);
  });

  it("should reject revoked writer from registering evidence", async function () {
    const [owner, writer] =
      await ethers.getSigners();

    await evidenceContract
      .connect(owner)
      .authorizeWriter(writer.address);

    await evidenceContract
      .connect(owner)
      .revokeWriter(writer.address);

    await expect(
      evidenceContract
        .connect(writer)
        .registerEvidence(
          "AUTH-TEST-004",
          "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
          "pending",
          0
        )
    ).to.be.revertedWith(
      "Not authorized to write"
    );
  });

  it("should reject non-owner from authorizing a writer", async function () {
    const [, nonOwner, writer] =
      await ethers.getSigners();

    await expect(
      evidenceContract
        .connect(nonOwner)
        .authorizeWriter(writer.address)
    ).to.be.revertedWith(
      "Only owner can perform this action"
    );
  });

  it("should reject non-owner from revoking a writer", async function () {
    const [, nonOwner, writer] =
      await ethers.getSigners();

    await expect(
      evidenceContract
        .connect(nonOwner)
        .revokeWriter(writer.address)
    ).to.be.revertedWith(
      "Only owner can perform this action"
    );
  });

  it("should reject zero address as writer", async function () {
    const [owner] =
      await ethers.getSigners();

    await expect(
      evidenceContract
        .connect(owner)
        .authorizeWriter(
          ethers.ZeroAddress
        )
    ).to.be.revertedWith(
      "Invalid writer address"
    );
  });

  it("should prevent owner from revoking itself", async function () {
    const [owner] =
      await ethers.getSigners();

    await expect(
      evidenceContract
        .connect(owner)
        .revokeWriter(owner.address)
    ).to.be.revertedWith(
      "Owner cannot be revoked"
    );
  });
});
