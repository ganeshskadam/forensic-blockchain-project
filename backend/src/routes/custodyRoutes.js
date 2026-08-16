const express = require("express");
const router = express.Router();

const custodyController = require("../controllers/custodyController");
const { verifyToken } = require("../middleware/authMiddleware");

// Add custody event
router.post(
  "/:evidence_id",
  verifyToken,
  custodyController.addCustodyEvent
);

// Get custody history
router.get(
  "/:evidence_id",
  verifyToken,
  custodyController.getCustodyHistory
);

// Verify custody history against blockchain
router.post(
  "/:evidence_id/verify",
  verifyToken,
  custodyController.verifyCustodyHistory
);

module.exports = router;
