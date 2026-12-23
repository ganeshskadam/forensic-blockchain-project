const custodyJournal = require("../services/custodyJournalService");
const { verifyCustodyTransaction } = require("../services/custodyBlockchainVerification");
const { executeCustodyOperation } = require("../services/custodyProcessingQueue");

const { executeBlockchainTransaction } = require("../services/blockchainTransactionService");
const pool = require("../db");
const { provider, contract } = require("../blockchain");
const crypto = require("crypto");

// Add a chain-of-custody event
exports.addCustodyEvent = async (req, res) => {

    const { evidence_id } = req.params;

    const {
        action,
        transferred_to,
        notes,
        request_id
    } = req.body || {};

    const performed_by = req.user.user_id;

    const allowedActions = [
        "collected",
        "registered",
        "transferred",
        "received",
        "examined",
        "archived"
    ];

    if (
        typeof request_id !== "string" ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(request_id)
    ) {
        return res.status(400).json({
            error: "A valid request_id UUID v4 is required"
        });
    }

    const requestId = request_id.toLowerCase();

    if (!allowedActions.includes(action)) {

        return res.status(400).json({
            error: "Invalid custody action",
            allowed_actions: allowedActions
        });

    }

    if (
        notes != null &&
        (
            typeof notes !== "string" ||
            notes.length > 10000 ||
            notes.includes(String.fromCharCode(0))
        )
    ) {

        return res.status(400).json({
            error: "Invalid custody notes"
        });

    }

    const recipientProvided =
        transferred_to != null &&
        transferred_to !== "";

    if (
        recipientProvided &&
        !(
            (
                typeof transferred_to === "number" &&
                Number.isInteger(transferred_to)
            ) ||
            (
                typeof transferred_to === "string" &&
                /^[1-9][0-9]{0,9}$/.test(transferred_to)
            )
        )
    ) {

        return res.status(400).json({
            error: "Invalid transferred_to user"
        });

    }

    const recipient =
        recipientProvided
            ? Number(transferred_to)
            : null;

    if (
        recipient !== null &&
        (
            !Number.isInteger(recipient) ||
            recipient <= 0 ||
            recipient > 2147483647
        )
    ) {

        return res.status(400).json({
            error: "Invalid transferred_to user"
        });

    }

    if (
        action === "transferred" &&
        recipient === null
    ) {

        return res.status(400).json({
            error: "transferred_to is required"
        });

    }

    const normalizedNotes = notes || null;

    return executeCustodyOperation(async () => {

        let journalCreated = false;

        let submittedTx = null;

        let confirmedReceipt = null;

        try {

            const evidence = await pool.query(`
                SELECT evidence_id, case_id
                FROM evidence
                WHERE evidence_id = $1
            `, [evidence_id]);

            if (evidence.rowCount !== 1) {

                return res.status(404).json({
                    error: "Evidence not found"
                });

            }

            const eventData = [
                evidence_id,
                action,
                performed_by,
                recipient || "",
                normalizedNotes || ""
            ].join("|");

            const eventHash = crypto
                .createHash("sha256")
                .update(eventData)
                .digest("hex");

            const contractAddress =
                await contract.getAddress();

            const journalData = {

                request_id: requestId,

                evidence_id,

                action,

                performed_by,

                transferred_to: recipient,

                notes: normalizedNotes,

                event_hash: eventHash,

                contract_address: contractAddress

            };

            const existing =
                await custodyJournal.getJournal(requestId);

            if (!existing) {

                if (
                    action !== "transferred" &&
                    recipient !== null
                ) {

                    return res.status(400).json({
                        error: "Recipient is only allowed for transfer actions"
                    });

                }

                if (action === "transferred") {

                    if (recipient === Number(performed_by)) {

                        return res.status(400).json({
                            error: "Cannot transfer evidence to the same user"
                        });

                    }

                    const caseId = evidence.rows[0].case_id;

                    if (caseId == null) {

                        return res.status(409).json({
                            error: "Evidence has no associated investigation case"
                        });

                    }

                    const recipientResult = await pool.query(`
                        SELECT
                            u.user_id,
                            u.role,
                            EXISTS (
                                SELECT 1
                                FROM case_assignments ca
                                WHERE ca.case_id = $2
                                  AND ca.user_id = u.user_id
                            ) AS assigned_to_case
                        FROM users u
                        WHERE u.user_id = $1 AND u.disabled_at IS NULL
                    `, [recipient, caseId]);

                    if (recipientResult.rowCount !== 1) {

                        return res.status(400).json({
                            error: "Transferred-to user not found"
                        });

                    }

                    const target = recipientResult.rows[0];

                    const authorized =
                        target.role === "admin" ||
                        (
                            target.role === "investigator" &&
                            target.assigned_to_case === true
                        );

                    if (!authorized) {

                        return res.status(403).json({
                            error: "Recipient is not authorized for this investigation case"
                        });

                    }

                }

                const incomplete = await pool.query(`
                    SELECT request_id
                    FROM custody_transaction_journal
                    WHERE evidence_id = $1
                      AND transaction_status <> 'completed'
                    LIMIT 1
                `, [evidence_id]);

                if (incomplete.rowCount > 0) {

                    return res.status(409).json({
                        error: "Previous custody operation requires recovery"
                    });

                }

            }

            const registration =
                await custodyJournal.createPendingCustody(
                    journalData
                );

            const journal = registration.journal;

            if (!registration.created) {

                if (
                    journal.transaction_status === "completed"
                ) {

                    const custody =
                        await custodyJournal.finalizeCustody(
                            requestId
                        );

                    return res.status(200).json({

                        message: "Custody request already completed",

                        request_id: requestId,

                        idempotent_replay: true,

                        custody,

                        blockchain: {

                            transaction_hash:
                                journal.blockchain_tx_hash,

                            block_number:
                                journal.blockchain_block_number,

                            event_hash:
                                journal.event_hash,

                            contract_address:
                                journal.contract_address

                        }

                    });

                }

                return res.status(409).json({

                    error: "Custody request already exists",

                    request_id: requestId,

                    transaction_status:
                        journal.transaction_status

                });

            }

            journalCreated = true;

            const dbCount = await pool.query(`
                SELECT COUNT(*)
                FROM custody_history
                WHERE evidence_id = $1
            `, [evidence_id]);

            const chainCount =
                await contract.getCustodyEventCount(
                    evidence_id
                );

            if (
                BigInt(dbCount.rows[0].count) !==
                BigInt(chainCount)
            ) {

                throw new Error(
                    "Existing custody sequence mismatch"
                );

            }

            const expectedIndex = BigInt(chainCount);

            const { tx, receipt } =
                await executeBlockchainTransaction(

                    (nonce) =>
                        contract.registerCustodyEvent(
                            evidence_id,
                            action,
                            "0x" + eventHash,
                            { nonce }
                        ),

                    {

                        onSubmitted: async transaction => {

                            submittedTx = transaction;

                            await custodyJournal.markSubmitted(
                                requestId,
                                transaction.hash
                            );

                        }

                    }

                );

            submittedTx = tx;

            confirmedReceipt = receipt;

            const confirmation =
                await verifyCustodyTransaction(
                    journal,
                    tx.hash,
                    expectedIndex
                );

            await custodyJournal.markConfirmed(
                requestId,
                confirmation
            );

            const custody =
                await custodyJournal.finalizeCustody(
                    requestId
                );

            return res.status(201).json({

                message:
                    "Chain-of-custody event recorded successfully",

                request_id: requestId,

                idempotent_replay: false,

                custody,

                blockchain: {

                    transaction_hash: tx.hash,

                    block_number: receipt.blockNumber,

                    event_index: confirmation.eventIndex,

                    event_hash: eventHash,

                    contract_address: contractAddress

                }

            });

        } catch (error) {

            console.error(
                "Custody registration error:",
                error
            );

            if (journalCreated) {

                if (submittedTx) {
                    error.blockchainTxHash =
                        submittedTx.hash;
                }

                if (confirmedReceipt) {
                    error.blockchainReceipt =
                        confirmedReceipt;
                }

                try {

                    await custodyJournal.markRecoveryRequired(
                        requestId,
                        error
                    );

                } catch (journalError) {

                    console.error(
                        "Custody recovery journal update failed:",
                        journalError.message
                    );

                }

                return res.status(503).json({

                    error:
                        "Custody registration could not be finalized",

                    request_id: requestId,

                    transaction_status:
                        "recovery_required",

                    message:
                        "Do not submit a new request ID for this operation"

                });

            }

            return res.status(
                error.statusCode === 409 ? 409 : 500
            ).json({

                error:
                    error.statusCode === 409
                        ? error.message
                        : "Custody registration failed"

            });

        }

    });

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
