const express = require("express");
const router = express.Router();

const custodyController =
  require("../controllers/custodyController");

const { verifyToken } =
  require("../middleware/authMiddleware");

const { requireRole } =
  require("../middleware/roleMiddleware");

const { requireCaseAccess } =
  require("../middleware/caseAccessMiddleware");

// Add custody event - investigator or admin
router.post(
  "/:evidence_id",
  verifyToken,
  requireRole("investigator", "admin"),
  requireCaseAccess,
  custodyController.addCustodyEvent
);

// Get custody history - investigator or admin
router.get(
  "/:evidence_id",
  verifyToken,
  requireRole("investigator", "admin"),
  requireCaseAccess,
  custodyController.getCustodyHistory
);

// Verify custody against blockchain - investigator or admin
router.post(
  "/:evidence_id/verify",
  verifyToken,
  requireRole("investigator", "admin"),
  requireCaseAccess,
  custodyController.verifyCustodyHistory
);

module.exports = router;
