const express = require("express");
const router = express.Router();

const investigationController =
  require("../controllers/investigationController");

const { verifyToken } =
  require("../middleware/authMiddleware");

const { requireRole } =
  require("../middleware/roleMiddleware");

// Investigation report - investigator or admin
router.get(
  "/:evidence_id",
  verifyToken,
  requireRole("investigator", "admin"),
  investigationController.getInvestigationReport
);

module.exports = router;
