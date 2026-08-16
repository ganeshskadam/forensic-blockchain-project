const pool = require("../db");
const { provider, contract } = require("../blockchain");
const crypto = require("crypto");

// Add a chain-of-custody event
exports.addCustodyEvent = async (req, res) => {
  const { evidence_id } = req.params;
  const { action, transferred_to, notes } = req.body;

  // Get authenticated user from JWT
  const performed_by = req.user.user_id;

  try {
    // 1. Check that evidence exists in PostgreSQL
    const evidence = await pool.query(
      "SELECT evidence_id FROM evidence WHERE evidence_id = $1",
      [evidence_id]
    );

    if (evidence.rows.length === 0) {
      return res.status(404).json({
        error: "Evidence not found"
      });
    }

    // 2. Validate custody action
    const allowedActions = [
      "collected",
      "registered",
      "transferred",
      "received",
      "examined",
      "archived"
    ];

    if (!action) {
      return res.status(400).json({
        error: "action is required"
      });
    }

    if (!allowedActions.includes(action)) {
      return res.status(400).json({
        error: "Invalid custody action",
        allowed_actions: allowedActions
      });
    }

    // 3. transferred action requires recipient
    if (action === "transferred" && !transferred_to) {
      return res.status(400).json({
        error: "transferred_to is required for transferred action"
      });
    }

    // 4. If transferred_to is provided, verify user exists
    if (transferred_to) {
      const user = await pool.query(
        "SELECT user_id FROM users WHERE user_id = $1",
        [transferred_to]
      );

      if (user.rows.length === 0) {
        return res.status(400).json({
          error: "Transferred-to user not found"
        });
      }
    }

    // 5. Create deterministic SHA-256 hash for custody event
    const eventData = [
      evidence_id,
      action,
      performed_by,
      transferred_to || "",
      notes || ""
    ].join("|");

    const eventHash = crypto
      .createHash("sha256")
      .update(eventData)
      .digest("hex");

    console.log("Custody event hash:", eventHash);

    // 6. Register custody event on blockchain
    console.log(
      `Registering custody event for ${evidence_id} on blockchain...`
    );

    const tx = await contract.registerCustodyEvent(
      evidence_id,
      action,
      "0x" + eventHash
    );

    console.log("Custody blockchain transaction:", tx.hash);

    const receipt = await tx.wait();

    console.log(
      "Custody blockchain confirmed in block:",
      receipt.blockNumber
    );

    // 7. Store custody event in PostgreSQL
    const result = await pool.query(
      `INSERT INTO custody_history
       (
         evidence_id,
         action,
         performed_by,
         transferred_to,
         notes,
         blockchain_tx_hash
       )
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        evidence_id,
        action,
        performed_by,
        transferred_to || null,
        notes || null,
        tx.hash
      ]
    );

    // 8. Return database + blockchain information
    res.status(201).json({
      message: "Chain-of-custody event recorded successfully",

      custody: result.rows[0],

      blockchain: {
        transaction_hash: tx.hash,
        block_number: receipt.blockNumber,
        event_hash: eventHash,
        contract_address: process.env.CONTRACT_ADDRESS
      }
    });

  } catch (err) {
    console.error("Add custody event error:", err);

    res.status(500).json({
      error: err.message
    });
  }
};


// Get complete chain-of-custody history
exports.getCustodyHistory = async (req, res) => {
  const { evidence_id } = req.params;

  try {
    // Check evidence exists
    const evidence = await pool.query(
      "SELECT evidence_id FROM evidence WHERE evidence_id = $1",
      [evidence_id]
    );

    if (evidence.rows.length === 0) {
      return res.status(404).json({
        error: "Evidence not found"
      });
    }

    // Get complete custody history
    const result = await pool.query(
      `SELECT
         ch.custody_id,
         ch.evidence_id,
         ch.action,
         ch.performed_by,
         u1.full_name AS performed_by_name,
         ch.transferred_to,
         u2.full_name AS transferred_to_name,
         ch.notes,
         ch.blockchain_tx_hash,
         ch.performed_at
       FROM custody_history ch
       LEFT JOIN users u1
         ON ch.performed_by = u1.user_id
       LEFT JOIN users u2
         ON ch.transferred_to = u2.user_id
       WHERE ch.evidence_id = $1
       ORDER BY ch.performed_at ASC, ch.custody_id ASC`,
      [evidence_id]
    );

    res.json({
      evidence_id,
      total_events: result.rows.length,
      custody_history: result.rows
    });

  } catch (err) {
    console.error("Get custody history error:", err);

    res.status(500).json({
      error: err.message
    });
  }
};
// Verify PostgreSQL custody history against blockchain
exports.verifyCustodyHistory = async (req, res) => {
  const { evidence_id } = req.params;
  const accessed_by = req.user.user_id;

  try {
    // 1. Check evidence exists
    const evidence = await pool.query(
      "SELECT evidence_id FROM evidence WHERE evidence_id = $1",
      [evidence_id]
    );

    if (evidence.rows.length === 0) {
      return res.status(404).json({
        error: "Evidence not found"
      });
    }

    // 2. Get custody history from PostgreSQL
    const dbResult = await pool.query(
      `SELECT
         custody_id,
         evidence_id,
         action,
         performed_by,
         transferred_to,
         notes,
         blockchain_tx_hash,
         performed_at
       FROM custody_history
       WHERE evidence_id = $1
       ORDER BY performed_at ASC, custody_id ASC`,
      [evidence_id]
    );

    const dbEvents = dbResult.rows;

    // 3. Get custody event count from blockchain
    const blockchainCount =
      await contract.getCustodyEventCount(evidence_id);

    const blockchainEventCount = Number(blockchainCount);

    // 4. Compare event counts
    if (dbEvents.length !== blockchainEventCount) {
      await pool.query(
        `INSERT INTO access_logs
         (evidence_id, accessed_by, action, ip_address)
         VALUES ($1, $2, $3, $4)`,
        [
          evidence_id,
          accessed_by,
          "custody_verify_failed",
          req.ip
        ]
      );

      return res.json({
        evidence_id,
        custody_verified: false,
        reason: "Custody event count mismatch",
        database_event_count: dbEvents.length,
        blockchain_event_count: blockchainEventCount
      });
    }

    // 5. Compare every custody event
    const verificationResults = [];

for (let i = 0; i < dbEvents.length; i++) {
  const dbEvent = dbEvents[i];

  // ========================================================
  // A. Get custody event from blockchain
  // ========================================================

  const blockchainEvent =
    await contract.getCustodyEvent(
      evidence_id,
      i
    );

  // ========================================================
  // B. Recreate the deterministic custody event hash
  // ========================================================

  const eventData = [
    evidence_id,
    dbEvent.action,
    dbEvent.performed_by,
    dbEvent.transferred_to || "",
    dbEvent.notes || ""
  ].join("|");

  const calculatedHash = crypto
    .createHash("sha256")
    .update(eventData)
    .digest("hex");

  const blockchainHash =
    blockchainEvent.eventHash
      .replace(/^0x/, "")
      .toLowerCase();

  const hashMatches =
    calculatedHash.toLowerCase() ===
    blockchainHash;

  const actionMatches =
    dbEvent.action ===
    blockchainEvent.action;

  // ========================================================
  // C. Verify PostgreSQL transaction hash
  //    against the actual blockchain transaction
  // ========================================================

  let transactionExists = false;
  let transactionSuccessful = false;
  let transactionContractMatches = false;
  let transactionFunctionMatches = false;
  let transactionEvidenceMatches = false;
  let transactionActionMatches = false;
  let transactionEventHashMatches = false;

  if (dbEvent.blockchain_tx_hash) {
    const tx = await provider.getTransaction(
      dbEvent.blockchain_tx_hash
    );

    const receipt =
      await provider.getTransactionReceipt(
        dbEvent.blockchain_tx_hash
      );

    transactionExists = !!tx;

    transactionSuccessful =
      !!receipt &&
      receipt.status === 1;

    transactionContractMatches =
      !!tx &&
      !!tx.to &&
      tx.to.toLowerCase() ===
        contract.target.toLowerCase();

    if (tx && tx.data) {
      try {
        const parsed =
          contract.interface.parseTransaction({
            data: tx.data,
            value: tx.value
          });

        if (parsed) {
          transactionFunctionMatches =
            parsed.name ===
            "registerCustodyEvent";

          if (
            transactionFunctionMatches &&
            parsed.args
          ) {
            const txEvidenceId =
              parsed.args[0].toString();

            const txAction =
              parsed.args[1].toString();

            const txEventHash =
              parsed.args[2]
                .toString()
                .replace(/^0x/, "")
                .toLowerCase();

            transactionEvidenceMatches =
              txEvidenceId === evidence_id;

            transactionActionMatches =
              txAction === dbEvent.action;

            transactionEventHashMatches =
              txEventHash === blockchainHash;
          }
        }
      } catch (decodeError) {
        console.error(
          "Failed to decode custody transaction:",
          decodeError
        );
      }
    }
  }

  // ========================================================
  // D. Final verification result
  // ========================================================

  const transactionVerified =
    transactionExists &&
    transactionSuccessful &&
    transactionContractMatches &&
    transactionFunctionMatches &&
    transactionEvidenceMatches &&
    transactionActionMatches &&
    transactionEventHashMatches;

  const eventVerified =
    hashMatches &&
    actionMatches &&
    transactionVerified;

  verificationResults.push({
    custody_id:
      dbEvent.custody_id,

    index: i,

    action_database:
      dbEvent.action,

    action_blockchain:
      blockchainEvent.action,

    hash_database:
      calculatedHash,

    hash_blockchain:
      blockchainHash,

    transaction_hash:
      dbEvent.blockchain_tx_hash,

    transaction_exists:
      transactionExists,

    transaction_successful:
      transactionSuccessful,

    transaction_contract_matches:
      transactionContractMatches,

    transaction_function_matches:
      transactionFunctionMatches,

    transaction_evidence_matches:
      transactionEvidenceMatches,

    transaction_action_matches:
      transactionActionMatches,

    transaction_event_hash_matches:
      transactionEventHashMatches,

    transaction_verified:
      transactionVerified,

    hash_matches:
      hashMatches,

    action_matches:
      actionMatches,

    verified:
      eventVerified
  });

  // ========================================================
  // E. Stop immediately when integrity fails
  // ========================================================

  if (!eventVerified) {
    await pool.query(
      `INSERT INTO access_logs
       (evidence_id, accessed_by, action, ip_address)
       VALUES ($1, $2, $3, $4)`,
      [
        evidence_id,
        accessed_by,
        "custody_verify_failed",
        req.ip
      ]
    );

    return res.json({
      evidence_id,
      custody_verified: false,
      reason:
        "Custody event or transaction integrity mismatch",
      verification_results:
        verificationResults
    });
  }
}
    // 6. Record successful verification
    await pool.query(
      `INSERT INTO access_logs
       (evidence_id, accessed_by, action, ip_address)
       VALUES ($1, $2, $3, $4)`,
      [
        evidence_id,
        accessed_by,
        "custody_verify",
        req.ip
      ]
    );

    // 7. Return verification result
    res.json({
      evidence_id,
      custody_verified: true,
      database_event_count: dbEvents.length,
      blockchain_event_count: blockchainEventCount,
      verification_results: verificationResults,
      status:
        "Chain of custody verified - database records match blockchain records"
    });

  } catch (err) {
    console.error(
      "Verify custody history error:",
      err
    );

    res.status(500).json({
      error: err.message
    });
  }
};
