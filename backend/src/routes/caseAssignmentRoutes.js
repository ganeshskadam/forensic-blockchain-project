const express = require("express");
const router = express.Router();

const caseAssignmentController =
  require("../controllers/caseAssignmentController");

const { verifyToken } =
  require("../middleware/authMiddleware");

const { requireRole } =
  require("../middleware/roleMiddleware");

// Assign case - admin only
router.post(
  "/:case_id",
  verifyToken,
  requireRole("admin"),
  caseAssignmentController.assignCase
);

// View case assignments - admin only
router.get(
  "/:case_id",
  verifyToken,
  requireRole("admin"),
  caseAssignmentController.getCaseAssignments
);

module.exports = router;
