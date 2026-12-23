const express = require("express");
const router = express.Router();

const authController = require("../controllers/authController");
const { verifyToken } = require("../middleware/authMiddleware");
const { requireRole } = require("../middleware/roleMiddleware");

router.post("/register", authController.register);
router.post("/login", authController.login);
router.post("/password",verifyToken,require("../services/changePassword"));

router.post("/reviewers", verifyToken, requireRole("admin"), authController.createReviewer);

// Admin only
const admin = [verifyToken, requireRole("admin")];
router.get("/approval", ...admin, authController.codeStatus);
router.post("/approval/prepare", ...admin, authController.prepareCode);
router.post("/approval/activate", ...admin, authController.activateCode);
router.post("/users", verifyToken, requireRole("admin"), authController.createManagedUser);
router.get(
  "/users",
  verifyToken,
  requireRole("admin"),
  authController.getAllUsers
);

router.patch("/users/:id/access", ...admin, require("../controllers/workspace").account);
router.get("/access-events", ...admin, require("../controllers/workspace").events);
router.post("/users/:id/sign-out",...admin,require("../controllers/workspace").signOut);
router.get("/review-summary",...admin,require("../services/reviewSummary").summary);
router.get("/recovery-history", ...admin, require("../services/recoveryHistory").history);
const legacy = require("../services/legacyReviews");
router.get("/legacy-reviews", ...admin, legacy.list);
router.post("/legacy-reviews", ...admin, legacy.record);
router.post("/recovery-report", ...admin, require("../services/recoveryReport").download);
module.exports = router;
