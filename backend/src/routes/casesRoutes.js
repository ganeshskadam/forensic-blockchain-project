const express = require("express");
const router = express.Router();

const casesController = require("../controllers/casesController");
const { verifyToken } = require("../middleware/authMiddleware");

router.post("/", verifyToken, casesController.createCase);
router.get("/", verifyToken, casesController.getAllCases);
router.get("/:id", verifyToken, casesController.getCaseById);

module.exports = router;
