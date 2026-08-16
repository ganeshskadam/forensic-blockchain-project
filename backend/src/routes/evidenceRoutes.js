const express = require("express");
const router = express.Router();

const evidenceController =
  require("../controllers/evidenceController");

const { verifyToken } =
  require("../middleware/authMiddleware");

const { requireRole } =
  require("../middleware/roleMiddleware");

const { requireCaseAccess } =
  require("../middleware/caseAccessMiddleware");

const upload =
  require("../middleware/uploadMiddleware");

// Upload evidence - investigator or admin
router.post(
  "/upload",
  verifyToken,
  requireRole("investigator", "admin"),
  upload.single("evidence"),
  requireCaseAccess,
  evidenceController.uploadEvidence
);

// Create evidence - investigator or admin
router.post(
  "/",
  verifyToken,
  requireRole("investigator", "admin"),
  requireCaseAccess,
  evidenceController.createEvidence
);

// View all evidence - investigator or admin
router.get(
  "/",
  verifyToken,
  requireRole("investigator", "admin"),
  evidenceController.getAllEvidence
);

// View evidence - investigator or admin
router.get(
  "/:id",
  verifyToken,
  requireRole("investigator", "admin"),
  requireCaseAccess,
  evidenceController.getEvidenceById
);

// Verify evidence - investigator or admin
router.post(
  "/:id/verify",
  verifyToken,
  requireRole("investigator", "admin"),
  requireCaseAccess,
  evidenceController.verifyEvidence
);

module.exports = router;
