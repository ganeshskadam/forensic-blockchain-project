const express = require("express");
const router = express.Router();

const evidenceController = require("../controllers/evidenceController");

router.post("/", evidenceController.createEvidence);
router.get("/", evidenceController.getAllEvidence);
router.get("/:id", evidenceController.getEvidenceById);
router.post("/:id/verify", evidenceController.verifyEvidence);

module.exports = router;
