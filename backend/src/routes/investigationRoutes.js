const express = require("express");
const router = express.Router();

const investigationController =
  require("../controllers/investigationController");

const { verifyToken } =
  require("../middleware/authMiddleware");

const { requireRole } =
  require("../middleware/roleMiddleware");

const { requireCaseAccess } =
  require("../middleware/caseAccessMiddleware");

// Investigation report - investigator or admin
router.get(
  "/:evidence_id",
  verifyToken,
  requireRole("investigator", "admin"),
  requireCaseAccess,
  investigationController.getInvestigationReport
);

module.exports = router;
