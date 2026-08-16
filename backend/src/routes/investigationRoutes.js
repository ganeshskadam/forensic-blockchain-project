const express = require("express");
const router = express.Router();

const investigationController =
  require("../controllers/investigationController");

const { verifyToken } =
  require("../middleware/authMiddleware");

router.get(
  "/:evidence_id",
  verifyToken,
  investigationController.getInvestigationReport
);

module.exports = router;
