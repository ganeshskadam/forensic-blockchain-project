const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const pool = require("../db");

// Register a new user
exports.register = (req, res) => createUser(req, res, "investigator");

const { createHash, timingSafeEqual } = require("node:crypto");
const attempts = new Map();

async function approveAdmin(req, res) {
  const id = req.user?.user_id;
  if (req.user?.role !== "admin" || !Number.isInteger(id)) {
    res.status(403).json({error:"Administrator required"});
    return false;
  }
  const digest = process.env["ADMIN_APPROVAL_" + id];
  if (!/^[a-f0-9]{64}$/.test(digest || "")) {
    res.status(503).json({error:"Set up your admin approval answer on the demo host first."});
    return false;
  }
  const now = Date.now();
  let limit = attempts.get(id);
  if (!limit || now >= limit.until) {
    limit = {count:0, until:now + 15 * 60 * 1000};
    attempts.set(id,limit);
  }
  if (limit.count >= 5) {
    res.status(429).json({error:"Too many verification attempts. Try again in 15 minutes."});
    return false;
  }
  limit.count++;
  const {currentPassword, approvalAnswer} = req.body;
  const {rows} = await pool.query(
    "SELECT password_hash FROM users WHERE user_id=$1 AND role='admin'", [id]);
  const passwordOK = rows.length === 1 && typeof currentPassword === "string" &&
    await bcrypt.compare(currentPassword, rows[0].password_hash);
  const answerOK = typeof approvalAnswer === "string" && timingSafeEqual(
    createHash("sha256").update(approvalAnswer.trim()).digest(), Buffer.from(digest,"hex"));
  if (!passwordOK || !answerOK) {
    res.status(403).json({error:"Admin verification failed."});
    return false;
  }
  attempts.delete(id);
  return true;
}

exports.createManagedUser = async (req, res) => {
  const role = req.body?.role;
  if (!["investigator", "forensic_analyst", "legal_staff", "admin"].includes(role)) {
    return res.status(400).json({error: "Choose a valid user role"});
  }
  if (role === "admin") {
    try {
      if (!await approveAdmin(req, res)) return;
    } catch {
      return res.status(503).json({error:"Admin verification unavailable"});
    }
    if (req.body.password === req.body.currentPassword || req.body.password === req.body.approvalAnswer.trim()) {
      return res.status(400).json({error:"Use a separate password for the new administrator."});
    }
  }
  return createUser(req, res, role);
};

exports.createReviewer = (req, res) => {
  const role = req.body?.role;
  if (!["forensic_analyst", "legal_staff"].includes(role)) {
    return res.status(400).json({error:"Choose an analyst or legal staff account"});
  }
  return createUser(req, res, role);
};

async function createUser(req, res, role) {
  const { full_name, email, password } = req.body || {};



  // Validate required fields
  if (
    typeof full_name !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string" ||
    !full_name.trim() ||
    !email.trim() ||
    !password
  ) {
    return res.status(400).json({
      error: "Full name, email and password are required"
    });
  }

  // Validate field lengths against database limits
  if (full_name.trim().length > 150) {
    return res.status(400).json({
      error: "Full name is too long"
    });
  }

  if (email.trim().length > 150) {
    return res.status(400).json({
      error: "Email is too long"
    });
  }

  // Basic email format validation
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(email.trim())) {
    return res.status(400).json({
      error: "Invalid email format"
    });
  }

  // Minimum password length
  if (password.length < 8) {
    return res.status(400).json({
      error: "Password must be at least 8 characters"
    });
  }

  try {
    // Check whether email already exists
    const existing = await pool.query(
      "SELECT user_id FROM users WHERE email = $1",
      [email.trim()]
    );

    if (existing.rows.length > 0) {
      return res.status(400).json({
        error: "Email already registered"
      });
    }

    // Hash password
    const password_hash = await bcrypt.hash(password, 10);

    // Only the admin endpoint can supply a reviewer role
    const result = await pool.query(
      `INSERT INTO users
       (full_name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING user_id, full_name, email, role, created_at`,
      [
        full_name.trim(),
        email.trim(),
        password_hash,
        role
      ]
    );

    res.status(201).json(result.rows[0]);

  } catch (err) {
    console.error("Registration error:", err);

    res.status(500).json({
      error: "Internal server error"
    });
  }
};

// Login
exports.login = async (req, res) => {
  const { email, password } = req.body || {};

  try {
    const result = await pool.query(
      "SELECT * FROM users WHERE email = $1",
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        error: "Invalid email or password"
      });
    }

    const user = result.rows[0];

    // Compare password with stored hash
    const validPassword = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!validPassword) {
      return res.status(401).json({
        error: "Invalid email or password"
      });
    }

    // Create JWT
    const token = jwt.sign(
      {
        user_id: user.user_id,
        role: user.role,
        email: user.email
      },
      process.env.JWT_SECRET,
      {
        expiresIn: process.env.JWT_EXPIRES_IN
      }
    );

    res.json({
      message: "Login successful",
      token,
      user: {
        user_id: user.user_id,
        full_name: user.full_name,
        email: user.email,
        role: user.role
      }
    });

  } catch (err) {
    console.error("Login error:", err);

    res.status(500).json({
      error: "Internal server error"
    });
  }
};

// Get all users - admin only
exports.getAllUsers = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT user_id, full_name, email, role, created_at
       FROM users
       ORDER BY created_at DESC`
    );

    res.json(result.rows);

  } catch (err) {
    console.error("Get users error:", err);

    res.status(500).json({
      error: "Internal server error"
    });
  }
};
