const express = require("express");
const router = express.Router();

const evidenceController = require("../controllers/evidenceController");
const { verifyToken } = require("../middleware/authMiddleware");
const { requireRole } = require("../middleware/roleMiddleware");
const upload = require("../middleware/uploadMiddleware");

// Upload evidence - investigator or admin
router.post(
  "/upload",
  verifyToken,
  requireRole("investigator", "admin"),
  upload.single("evidence"),
  evidenceController.uploadEvidence
);

// Create evidence - investigator or admin
router.post(
  "/",
  verifyToken,
  requireRole("investigator", "admin"),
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
  evidenceController.getEvidenceById
);

// Verify evidence - investigator or admin
router.post(
  "/:id/verify",
  verifyToken,
  requireRole("investigator", "admin"),
  evidenceController.verifyEvidence
);

module.exports = router;
