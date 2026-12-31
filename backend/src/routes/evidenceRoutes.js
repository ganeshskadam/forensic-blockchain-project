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

const batch121 = require("../services/batch121").handlers(
  require("../db"), () => require("../services/forensicAIService"));
router.get("/batch/plan", verifyToken, requireRole("admin"), batch121.plan);
router.post("/batch/run", verifyToken, requireRole("admin"), batch121.run);

// Master audit console - admin only
router.get(
  "/audit/all",
  verifyToken,
  requireRole("admin"),
  evidenceController.getMasterAudit
);

// Generate password-protected audit report - admin only
router.post(
  "/:id/audit-report",
  verifyToken,
  requireRole("admin"),
  evidenceController.downloadEvidenceAuditReport
);

// Evidence audit trail - investigator or admin
router.get(
  "/:id/audit",
  verifyToken,
  requireRole("investigator", "admin"),
  requireCaseAccess,
  evidenceController.getEvidenceAudit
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

const analysis = require("../services/analysisHistory");
const reviewers = requireRole("forensic_analyst", "legal_staff");
router.get("/review/assigned", verifyToken, reviewers, require("../services/reviewList"));
router.get("/:id/review-history", verifyToken, reviewers, requireCaseAccess, analysis.list);
router.post("/:id/review-history", verifyToken, requireRole("forensic_analyst"), requireCaseAccess, analysis.repeat);

const readers = [verifyToken, requireRole("investigator", "admin"), requireCaseAccess];
router.get("/:id/preview-history", verifyToken, requireRole("admin"), requireCaseAccess, require("../services/preview").history);
router.get("/:id/preview", ...readers, require("../services/preview").preview);
router.get("/:id/analyses", ...readers, analysis.list);
router.post("/:id/analyses", ...readers, analysis.repeat);

module.exports = router;
