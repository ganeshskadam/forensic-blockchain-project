const express = require("express");
const router = express.Router();

const authController = require("../controllers/authController");
const { verifyToken } = require("../middleware/authMiddleware");
const { requireRole } = require("../middleware/roleMiddleware");

router.post("/register", authController.register);
router.post("/register/confirm", require("../services/employeeRegistry").confirm);
router.post("/login", authController.login);
router.post("/password",verifyToken,require("../services/changePassword"));
router.post("/email-change",verifyToken,require("../services/emailChange"));

router.post("/reviewers", verifyToken, requireRole("admin"), authController.createReviewer);

// Admin only
const admin = [verifyToken, requireRole("admin")];
router.get("/security-overview", ...admin, require("../services/securityOverview"));
router.post("/authenticator/verify",require("../services/secondFactor").verify);
router.post("/authenticator/assist",...admin,authController.assistAuthenticator);
router.post("/authenticator/personal-pdf", ...admin, require("../services/personalMail").deliver);
const registry = require("../services/employeeRegistry");
router.get("/registry", ...admin, registry.list);
router.post("/registry", ...admin, registry.add);
router.post("/registry/retire", ...admin, registry.retire);
router.post("/registry/decision", ...admin, require("../services/enrollment").decide);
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
