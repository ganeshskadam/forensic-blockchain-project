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
  require("../controllers/workspace").assign
);

// View case assignments - admin only
router.get(
  "/:case_id",
  verifyToken,
  requireRole("admin"),
  caseAssignmentController.getCaseAssignments
);

router.delete("/:case_id/:assignment",verifyToken,requireRole("admin"),require("../controllers/workspace").remove);
module.exports = router;
