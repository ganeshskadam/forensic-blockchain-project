const express = require("express");
const router = express.Router();

const evidenceController = require("../controllers/evidenceController");
const { verifyToken } = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");

router.post(
  "/upload",
  verifyToken,
  upload.single("evidence"),
  evidenceController.uploadEvidence
);

router.post("/", verifyToken, evidenceController.createEvidence);
router.get("/", verifyToken, evidenceController.getAllEvidence);
router.get("/:id", verifyToken, evidenceController.getEvidenceById);
router.post("/:id/verify", verifyToken, evidenceController.verifyEvidence);

module.exports = router;
