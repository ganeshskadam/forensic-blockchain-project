const express = require("express");
const router = express.Router();

const casesController =
  require("../controllers/casesController");

const { verifyToken } =
  require("../middleware/authMiddleware");

const { requireRole } =
  require("../middleware/roleMiddleware");

// Create case - admin only
router.post(
  "/",
  verifyToken,
  requireRole("admin"),
  casesController.createCase
);

// View cases - investigator or admin
router.get(
  "/",
  verifyToken,
  requireRole("investigator", "admin"),
  casesController.getAllCases
);

// View one case - investigator or admin
router.get(
  "/:id",
  verifyToken,
  requireRole("investigator", "admin"),
  casesController.getCaseById
);

router.patch("/:id/status",verifyToken,requireRole("admin"),require("../controllers/workspace").status);
router.get("/:id/timeline",verifyToken,requireRole("admin","investigator"),require("../controllers/workspace").timeline);
router.patch("/:id/priority",verifyToken,requireRole("admin"),require("../controllers/workspace").priority);
module.exports = router;
