const express = require("express");
const router = express.Router();

const authController = require("../controllers/authController");
const { verifyToken } = require("../middleware/authMiddleware");
const { requireRole } = require("../middleware/roleMiddleware");

router.post("/register", authController.register);
router.post("/login", authController.login);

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

module.exports = router;
