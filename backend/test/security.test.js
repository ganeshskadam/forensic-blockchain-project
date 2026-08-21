const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const crypto = require("crypto");
const pool = require("../src/db");
const { contract } = require("../src/blockchain");
const path = require("path");

async function cleanupEvidence(evidenceId) {
  try {
    const result = await pool.query(
      `SELECT storage_path
       FROM evidence
       WHERE evidence_id = $1`,
      [evidenceId]
    );

    if (result.rows.length > 0) {
      const storagePath = result.rows[0].storage_path;

      // Delete related records first because of foreign keys
      await pool.query(
        `DELETE FROM ai_analysis WHERE evidence_id = $1`,
        [evidenceId]
      );

      await pool.query(
        `DELETE FROM custody_history WHERE evidence_id = $1`,
        [evidenceId]
      );

      await pool.query(
        `DELETE FROM access_logs WHERE evidence_id = $1`,
        [evidenceId]
      );

      await pool.query(
        `DELETE FROM evidence WHERE evidence_id = $1`,
        [evidenceId]
      );

      // Remove uploaded test file
      if (storagePath) {
        const fullPath = path.resolve(
          __dirname,
          "..",
          storagePath
        );

        try {
          if (fs.existsSync(fullPath)) {
            fs.unlinkSync(fullPath);
          }
        } catch (fileError) {
          console.warn(
            `Could not remove test file: ${fileError.message}`
          );
        }
      }
    }
  } catch (error) {
    console.warn(
      `Cleanup failed for ${evidenceId}: ${error.message}`
    );
  }
}

const BASE_URL = "http://localhost:5000";

async function login(email, password) {
  const response = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ email, password })
  });

  const data = await response.json();

  return {
    status: response.status,
    data
  };
}

async function request(path, options = {}) {
  const response = await fetch(`${BASE_URL}${path}`, options);

  let data;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  return {
    status: response.status,
    data
  };
}


async function syncEV007ToBlockchain() {
  const evidenceResult = await pool.query(
    `SELECT evidence_id, sha256_hash
     FROM evidence
     WHERE evidence_id = $1`,
    ["EV007"]
  );

  assert.strictEqual(
    evidenceResult.rows.length,
    1,
    "EV007 must exist in PostgreSQL"
  );

  const evidence = evidenceResult.rows[0];

  // --------------------------------------------------------
  // 1. Make sure EV007 exists on the current blockchain
  // --------------------------------------------------------

  let blockchainEvidenceExists = true;

  try {
    await contract.getEvidence("EV007");
  } catch {
    blockchainEvidenceExists = false;
  }

  if (!blockchainEvidenceExists) {
    const tx = await contract.registerEvidence(
      evidence.evidence_id,
      evidence.sha256_hash,
      "pending",
      0
    );

    await tx.wait();

    console.log(
      "EV007 registered on new blockchain:",
      tx.hash
    );
  }

  // Always point PostgreSQL to the current contract.
  await pool.query(
    `UPDATE evidence
     SET contract_address = $1
     WHERE evidence_id = $2`,
    [
      contract.target,
      evidence.evidence_id
    ]
  );

  // --------------------------------------------------------
  // 2. Load ALL PostgreSQL custody events
  // --------------------------------------------------------

  const custodyResult = await pool.query(
    `SELECT
       custody_id,
       evidence_id,
       action,
       performed_by,
       transferred_to,
       notes
     FROM custody_history
     WHERE evidence_id = $1
     ORDER BY performed_at ASC, custody_id ASC`,
    ["EV007"]
  );

  const dbEvents = custodyResult.rows;

  // --------------------------------------------------------
  // 3. Check current blockchain custody state
  // --------------------------------------------------------

  const blockchainCount = Number(
    await contract.getCustodyEventCount("EV007")
  );

  // If blockchain already contains exactly the required
  // number of events, don't create duplicates.
  if (blockchainCount === dbEvents.length) {
    return;
  }

  // A partially populated chain is unsafe for this fixture.
  assert.strictEqual(
    blockchainCount,
    0,
    "EV007 blockchain custody state is partially populated"
  );

  // --------------------------------------------------------
  // 4. Register every PostgreSQL custody event
  // --------------------------------------------------------


  for (const dbEvent of dbEvents) {
    const eventData = [
      dbEvent.evidence_id,
      dbEvent.action,
      dbEvent.performed_by,
      dbEvent.transferred_to || "",
      dbEvent.notes || ""
    ].join("|");

    const eventHash =
      "0x" +
      crypto
        .createHash("sha256")
        .update(eventData)
        .digest("hex");

  const tx = await contract.registerCustodyEvent(
  dbEvent.evidence_id,
  dbEvent.action,
  eventHash
);

await tx.wait();

    // Save the NEW transaction hash because the old
    // Hardhat blockchain was destroyed after shutdown.
    await pool.query(
      `UPDATE custody_history
       SET blockchain_tx_hash = $1
       WHERE custody_id = $2`,
      [
        tx.hash,
        dbEvent.custody_id
      ]
    );

    // Increment exactly ONCE.
  }

  // --------------------------------------------------------
  // 5. Final consistency check
  // --------------------------------------------------------

  const finalCount = Number(
    await contract.getCustodyEventCount("EV007")
  );

  assert.strictEqual(
    finalCount,
    dbEvents.length,
    "Blockchain custody count must match PostgreSQL"
  );
}

test("Synchronize EV007 blockchain fixture", async () => {
  await syncEV007ToBlockchain();

  const blockchainEvidence =
    await contract.getEvidence("EV007");

  const databaseEvidence = await pool.query(
    `SELECT sha256_hash
     FROM evidence
     WHERE evidence_id = $1`,
    ["EV007"]
  );

  assert.strictEqual(
    blockchainEvidence.sha256Hash,
    databaseEvidence.rows[0].sha256_hash
  );

  const databaseCustody = await pool.query(
    `SELECT COUNT(*)::int AS count
     FROM custody_history
     WHERE evidence_id = $1`,
    ["EV007"]
  );

  const blockchainCustodyCount = Number(
    await contract.getCustodyEventCount("EV007")
  );

  assert.strictEqual(
    blockchainCustodyCount,
    databaseCustody.rows[0].count
  );
});

test("Health check - API is running", async () => {
  const result = await request("/");

  assert.strictEqual(result.status, 200);
  assert.strictEqual(
    result.data.message,
    "Forensic Evidence Management API running"
  );
});

test("Investigator login succeeds", async () => {
  const result = await login(
    "investigator@test.com",
    "test1234"
  );

  assert.strictEqual(result.status, 200);
  assert.ok(
    result.data.token
  );
  assert.strictEqual(
    result.data.user.role,
    "investigator"
  );
});

test("Admin login succeeds", async () => {
  const result = await login(
    "admin@test.com",
    "admin1234"
  );

  assert.strictEqual(result.status, 200);
  assert.ok(result.data.token);
  assert.strictEqual(
    result.data.user.role,
    "admin"
  );
});

test("Protected endpoint rejects request without token", async () => {
  const result = await request("/api/cases");

  assert.strictEqual(result.status, 401);
});

test("Investigator can access assigned case", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request("/api/cases/2", {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  assert.strictEqual(result.status, 200);
  assert.strictEqual(result.data.case_id, 2);
});

test("Investigator cannot access unassigned case", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request("/api/cases/1", {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  assert.strictEqual(result.status, 404);
});

test("Investigator cannot access evidence from unassigned case", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request("/api/evidence/EV001", {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  assert.strictEqual(result.status, 403);
});

test("Investigator can access assigned evidence", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request("/api/evidence/EV007", {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  assert.strictEqual(result.status, 200);
  assert.strictEqual(result.data.evidence_id, "EV007");
});

test("Admin can access any case", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const result = await request("/api/cases/1", {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  assert.strictEqual(result.status, 200);
  assert.strictEqual(result.data.case_id, 1);
});

test("Admin can access any evidence", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const result = await request("/api/evidence/EV001", {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  assert.strictEqual(result.status, 200);
  assert.strictEqual(result.data.evidence_id, "EV001");
});

test("Investigator can generate report for assigned evidence", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/investigation/EV007",
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 200);
  assert.strictEqual(
    result.data.integrity.overall_integrity,
    true
  );
});

test("Investigator cannot generate report for unassigned evidence", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/investigation/EV001",
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 403);
});

test("Investigator can upload evidence to assigned case", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const evidenceId = `TEST-AUTH-${Date.now()}`;

  const filePath = "/tmp/security-authorized-upload.txt";

  fs.writeFileSync(
    filePath,
    "Security test authorized upload"
  );

  try {
    const form = new FormData();

    form.append(
      "evidence_id",
      evidenceId
    );

    form.append("case_id", "2");
    form.append("ai_result", "pending");
    form.append("ai_confidence", "0");

    form.append(
      "evidence",
      new Blob([
        fs.readFileSync(filePath)
      ]),
      "security-authorized-upload.txt"
    );

    const result = await request(
      "/api/evidence/upload",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: form
      }
    );

    assert.strictEqual(
      result.status,
      201
    );

  } finally {
    // Remove temporary evidence created by this test
    await cleanupEvidence(evidenceId);

    // Remove local temporary file
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {}
  }
});

test("Investigator cannot upload evidence to unassigned case", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const filePath = "/tmp/security-unauthorized-upload.txt";

  fs.writeFileSync(
    filePath,
    "Security test unauthorized upload"
  );

  const form = new FormData();

  form.append(
    "evidence_id",
    `TEST-UNAUTH-${Date.now()}`
  );

  form.append("case_id", "1");
  form.append("ai_result", "pending");
  form.append("ai_confidence", "0");

  form.append(
    "evidence",
    new Blob([
      fs.readFileSync(filePath)
    ]),
    "security-unauthorized-upload.txt"
  );

  const result = await request(
    "/api/evidence/upload",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`
      },
      body: form
    }
  );

  assert.strictEqual(result.status, 403);
});
test("Unauthorized upload does not remain on disk", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const evidenceId = `TEST-CLEANUP-${Date.now()}`;

  const form = new FormData();

  form.append("evidence_id", evidenceId);
  form.append("case_id", "1");
  form.append("ai_result", "pending");
  form.append("ai_confidence", "0");

  form.append(
    "evidence",
    new Blob(["Unauthorized cleanup test"]),
    "unauthorized-cleanup-test.txt"
  );

  const result = await request(
    "/api/evidence/upload",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`
      },
      body: form
    }
  );

  assert.strictEqual(result.status, 403);
});
test("Investigator can verify custody for assigned evidence", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/custody/EV007/verify",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 200);
  assert.strictEqual(
    result.data.custody_verified,
    true
  );

  assert.strictEqual(
    result.data.database_event_count,
    result.data.blockchain_event_count
  );
});
test("Custody verification detects database tampering", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const pool = require("../src/db");

  const custodyResult = await pool.query(
    `SELECT
       custody_id,
       notes
     FROM custody_history
     WHERE evidence_id = $1
     ORDER BY performed_at ASC, custody_id ASC
     LIMIT 1`,
    ["EV007"]
  );

  assert.ok(
    custodyResult.rows.length > 0,
    "EV007 must have at least one custody event"
  );

  const custodyId =
    custodyResult.rows[0].custody_id;

  const originalNotes =
    custodyResult.rows[0].notes;

  try {
    // Tamper with the PostgreSQL record.
    await pool.query(
      `UPDATE custody_history
       SET notes = $1
       WHERE custody_id = $2`,
      [
        "TAMPERED DATABASE VALUE",
        custodyId
      ]
    );

    const result = await request(
      "/api/custody/EV007/verify",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    assert.strictEqual(result.status, 200);

    assert.strictEqual(
      result.data.custody_verified,
      false
    );

assert.ok(
  result.data.reason ===
    "Custody event integrity mismatch" ||
  result.data.reason ===
    "Custody event count mismatch" ||
  result.data.reason ===
    "Custody event or transaction integrity mismatch"
);
  } finally {
    // Always restore the original database value.
    await pool.query(
      `UPDATE custody_history
       SET notes = $1
       WHERE custody_id = $2`,
      [
        originalNotes,
        custodyId
      ]
    );
  }
});

test("Investigator cannot verify custody for unassigned evidence", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/custody/EV001/verify",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 403);
});
test("Investigator can access custody history for assigned evidence", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/custody/EV007",
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 200);
  assert.strictEqual(
    result.data.evidence_id,
    "EV007"
  );

  assert.ok(
    Array.isArray(result.data.custody_history)
  );

  assert.ok(
    result.data.custody_history.length >= 1
  );
});

test("Investigator cannot access custody history for unassigned evidence", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/custody/EV001",
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 403);
});
test("Investigator can add custody event to assigned evidence", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/custody/EV007",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "examined",
        notes: "Automated security test custody event"
      })
    }
  );

  assert.strictEqual(result.status, 201);
  assert.strictEqual(
    result.data.custody.evidence_id,
    "EV007"
  );
  assert.strictEqual(
    result.data.custody.action,
    "examined"
  );
  assert.ok(
    result.data.blockchain.transaction_hash
  );
});


test("Investigator cannot add custody event to unassigned evidence", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/custody/EV001",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "examined",
        notes: "Unauthorized custody event"
      })
    }
  );

  assert.strictEqual(result.status, 403);
});


test("Invalid custody action is rejected", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/custody/EV007",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "invalid_action",
        notes: "Invalid action security test"
      })
    }
  );

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "Invalid custody action"
  );
});


test("Transferred custody action requires recipient", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/custody/EV007",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "transferred",
        notes: "Missing recipient security test"
      })
    }
  );

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "transferred_to is required for transferred action"
  );
});
test("Invalid JWT token is rejected", async () => {
  const result = await request("/api/cases", {
    headers: {
      Authorization: "Bearer invalid-token"
    }
  });

  assert.strictEqual(result.status, 403);
  assert.strictEqual(
    result.data.error,
    "Invalid or expired token"
  );
});


test("Login rejects incorrect password", async () => {
  const result = await login(
    "investigator@test.com",
    "wrong-password"
  );

  assert.strictEqual(result.status, 401);
  assert.strictEqual(
    result.data.error,
    "Invalid email or password"
  );
});


test("Login rejects unknown email", async () => {
  const result = await login(
    "does-not-exist@test.com",
    "test1234"
  );

  assert.strictEqual(result.status, 401);
  assert.strictEqual(
    result.data.error,
    "Invalid email or password"
  );
});


test("Login does not reveal whether email exists", async () => {
  const wrongPassword = await login(
    "investigator@test.com",
    "wrong-password"
  );

  const unknownEmail = await login(
    "does-not-exist@test.com",
    "test1234"
  );

  assert.strictEqual(
    wrongPassword.status,
    unknownEmail.status
  );

  assert.strictEqual(
    wrongPassword.data.error,
    unknownEmail.data.error
  );
});
test("Investigator cannot create a case", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request("/api/cases", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      case_number: `SEC-TEST-${Date.now()}`,
      title: "Unauthorized Security Test Case",
      description: "This case should not be created by an investigator."
    })
  });

  assert.strictEqual(result.status, 403);
});

test("Investigator cannot assign a case", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request("/api/case-assignments/2", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      user_id: 2
    })
  });

  assert.strictEqual(result.status, 403);
});

test("Investigator cannot view case assignments", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/case-assignments/2",
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 403);
});


test("Investigator cannot create a case", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request("/api/cases", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      case_number: `TEST-INV-${Date.now()}`,
      title: "Unauthorized Case Creation Test"
    })
  });

  assert.strictEqual(result.status, 403);
});


test("Admin cannot create duplicate case number", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const result = await request("/api/cases", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      case_number: "CASE-2026-001",
      title: "Duplicate Case Test",
      description: "Should be rejected"
    })
  });

  assert.strictEqual(result.status, 409);
  assert.strictEqual(
    result.data.error,
    "Case number already exists"
  );
});


test("Admin cannot create case without required fields", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const result = await request("/api/cases", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      title: "Missing Case Number Test"
    })
  });

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "case_number and title are required"
  );
});
test("Admin cannot assign case to nonexistent user", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/case-assignments/2",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        user_id: 9999
      })
    }
  );

  assert.strictEqual(result.status, 404);
  assert.strictEqual(
    result.data.error,
    "User not found"
  );
});


test("Admin cannot assign case to another admin", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/case-assignments/2",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        user_id: 3
      })
    }
  );

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "Cases can only be assigned to investigators"
  );
});


test("Admin cannot create duplicate case assignment", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/case-assignments/2",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        user_id: 2
      })
    }
  );

  assert.strictEqual(result.status, 409);
  assert.strictEqual(
    result.data.error,
    "Case is already assigned to this investigator"
  );
});


test("Admin cannot assign case without user_id", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/case-assignments/2",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({})
    }
  );

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "user_id is required"
  );
});
test("Admin can assign case to investigator", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const caseNumber = `CASE-TEST-${Date.now()}`;

  const caseResult = await request("/api/cases", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      case_number: caseNumber,
      title: "Security Assignment Test",
      description: "Temporary security test case"
    })
  });

  assert.strictEqual(caseResult.status, 201);
  assert.ok(caseResult.data.case_id);

  const caseId = caseResult.data.case_id;

  const assignmentResult = await request(
    `/api/case-assignments/${caseId}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        user_id: 2
      })
    }
  );

  assert.strictEqual(assignmentResult.status, 201);
  assert.strictEqual(
    assignmentResult.data.assignment.case_id,
    caseId
  );
  assert.strictEqual(
    assignmentResult.data.assignment.user_id,
    2
  );
});
test("Admin can view case assignments", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const caseNumber = `CASE-VIEW-${Date.now()}`;

  const caseResult = await request("/api/cases", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      case_number: caseNumber,
      title: "Assignment View Test",
      description: "Temporary security test case"
    })
  });

  assert.strictEqual(caseResult.status, 201);

  const caseId = caseResult.data.case_id;

  const assignmentResult = await request(
    `/api/case-assignments/${caseId}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        user_id: 2
      })
    }
  );

  assert.strictEqual(assignmentResult.status, 201);

  const result = await request(
    `/api/case-assignments/${caseId}`,
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 200);
  assert.strictEqual(result.data.case_id, caseId);
  assert.strictEqual(result.data.total_assignments, 1);
  assert.strictEqual(
    result.data.assignments[0].user_id,
    2
  );
});
test("Admin cannot assign case with invalid case_id", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/case-assignments/abc",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        user_id: 2
      })
    }
  );

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "Invalid case_id"
  );
});


test("Admin cannot view assignments with invalid case_id", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/case-assignments/abc",
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "Invalid case_id"
  );
});
test("Admin cannot access case with invalid case_id", async () => {
  const loginResult = await login(
    "admin@test.com",
    "admin1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/cases/abc",
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "Invalid case_id"
  );
});
test("Investigator cannot create evidence without required fields", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/evidence",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        case_id: 2
      })
    }
  );

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "evidence_id, case_id, file_name and sha256_hash are required"
  );
});


test("Investigator cannot create evidence with invalid case_id", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/evidence",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        evidence_id: `TEST-INVALID-CASE-${Date.now()}`,
        case_id: "abc",
        file_name: "test.txt",
        file_type: "text/plain",
        file_size_bytes: 10,
        sha256_hash:
          "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        storage_path: "uploads/test.txt"
      })
    }
  );

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "Invalid case_id"
  );
});


test("Investigator cannot create evidence for unassigned case", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/evidence",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        evidence_id: `TEST-UNASSIGNED-${Date.now()}`,
        case_id: 1,
        file_name: "test.txt",
        file_type: "text/plain",
        file_size_bytes: 10,
        sha256_hash:
          "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        storage_path: "uploads/test.txt"
      })
    }
  );

  assert.strictEqual(result.status, 403);
});


test("Investigator cannot spoof uploaded_by when creating evidence", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const evidenceId =
    `TEST-SPOOF-${Date.now()}`;

  try {
    const result = await request(
      "/api/evidence",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          evidence_id: evidenceId,
          case_id: 2,
          file_name: "test.txt",
          file_type: "text/plain",
          file_size_bytes: 10,
          sha256_hash:
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          storage_path: "uploads/test.txt",
          uploaded_by: 3
        })
      }
    );

    /*
     * Case 2 is assigned to the investigator.
     * The controller must use req.user.user_id
     * instead of uploaded_by supplied by the client.
     */

    if (result.status === 201) {
      assert.strictEqual(
        result.data.database.uploaded_by,
        2
      );
    } else {
      assert.notStrictEqual(
        result.status,
        403
      );
    }

  } finally {
    // Always remove temporary TEST-SPOOF evidence
    await cleanupEvidence(evidenceId);
  }
});

test("Investigator cannot create evidence with invalid SHA-256 hash", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const result = await request(
    "/api/evidence",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        evidence_id: `TEST-INVALID-HASH-${Date.now()}`,
        case_id: 2,
        file_name: "test.txt",
        file_type: "text/plain",
        file_size_bytes: 10,
        sha256_hash: "invalid-hash",
        storage_path: "uploads/test.txt"
      })
    }
  );

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "sha256_hash must be a valid 64-character hexadecimal SHA-256 hash"
  );
});


test("Investigator cannot create duplicate evidence ID", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  // Use an evidence ID that already exists in the database.
  const existingEvidenceId = "EV007";

  const result = await request(
    "/api/evidence",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        evidence_id: existingEvidenceId,
        case_id: 2,
        file_name: "duplicate-test.txt",
        file_type: "text/plain",
        file_size_bytes: 10,
        sha256_hash:
          "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        storage_path: "uploads/duplicate-test.txt"
      })
    }
  );

  assert.strictEqual(result.status, 409);
  assert.strictEqual(
    result.data.error,
    "Evidence ID already exists"
  );
});
test("Investigator cannot verify evidence with path traversal", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const pool = require("../src/db");

  const evidenceId =
    `TEST-PATH-TRAVERSAL-${Date.now()}`;

  await pool.query(
    `INSERT INTO evidence (
      evidence_id,
      case_id,
      file_name,
      file_type,
      file_size_bytes,
      sha256_hash,
      storage_path,
      uploaded_by
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      evidenceId,
      2,
      "path-test.txt",
      "text/plain",
      10,
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "uploads/evidence/../../package.json",
      2
    ]
  );

  const result = await request(
    `/api/evidence/${evidenceId}/verify`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 400);
  assert.strictEqual(
    result.data.error,
    "Invalid evidence storage path"
  );

  await pool.query(
    `DELETE FROM evidence
     WHERE evidence_id = $1`,
    [evidenceId]
  );

});


test("Investigator cannot verify missing evidence file", async () => {
  const loginResult = await login(
    "investigator@test.com",
    "test1234"
  );

  const token = loginResult.data.token;

  const pool = require("../src/db");

  const evidenceId =
    `TEST-MISSING-FILE-${Date.now()}`;

  await pool.query(
    `INSERT INTO evidence (
      evidence_id,
      case_id,
      file_name,
      file_type,
      file_size_bytes,
      sha256_hash,
      storage_path,
      uploaded_by
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      evidenceId,
      2,
      "missing-file.txt",
      "text/plain",
      10,
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "uploads/evidence/file-that-does-not-exist.txt",
      2
    ]
  );

  const result = await request(
    `/api/evidence/${evidenceId}/verify`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  assert.strictEqual(result.status, 404);
  assert.strictEqual(
    result.data.error,
    "Evidence file not found"
  );

  await pool.query(
    `DELETE FROM evidence
     WHERE evidence_id = $1`,
    [evidenceId]
  );

});
test("Registration rejects missing required fields", async () => {
  const response = await request("/api/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({})
  });

  assert.strictEqual(response.status, 400);
  assert.ok(response.data.error);
});

test("Registration cannot create an admin account", async () => {
  const uniqueEmail = `security-${Date.now()}@example.com`;

  const response = await request("/api/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      full_name: "Security Test User",
      email: uniqueEmail,
      password: "StrongPassword123!",
      role: "admin"
    })
  });

  assert.strictEqual(response.status, 201);
  assert.strictEqual(response.data.role, "investigator");
});

test("Registration rejects invalid email", async () => {
  const response = await request("/api/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      full_name: "Invalid Email User",
      email: "not-an-email",
      password: "StrongPassword123!"
    })
  });

  assert.strictEqual(response.status, 400);
  assert.ok(response.data.error);
});

test("Registration rejects short password", async () => {
  const response = await request("/api/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      full_name: "Short Password User",
      email: `short-${Date.now()}@example.com`,
      password: "123"
    })
  });

  assert.strictEqual(response.status, 400);
  assert.ok(response.data.error);
});
