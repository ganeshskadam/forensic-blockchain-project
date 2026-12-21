const express = require("express");
const cors = require("cors");
require("dotenv").config();

const authRoutes = require("./routes/authRoutes");
const casesRoutes = require("./routes/casesRoutes");
const evidenceRoutes = require("./routes/evidenceRoutes");
const custodyRoutes = require("./routes/custodyRoutes");
const investigationRoutes =
  require("./routes/investigationRoutes");
const caseAssignmentRoutes =
  require("./routes/caseAssignmentRoutes");

const app = express();

app.use(cors({ origin: ["http://127.0.0.1:15173", "http://localhost:5173", "http://127.0.0.1:5173"] }));
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/cases", casesRoutes);
app.use("/api/evidence", evidenceRoutes);
app.use("/api/custody", custodyRoutes);
app.use(
  "/api/investigation",
  investigationRoutes
);
app.use(
  "/api/case-assignments",
  caseAssignmentRoutes
);

app.get("/", (req, res) => {
  res.json({
    message: "Forensic Evidence Management API running"
  });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Server running on port ${PORT}`);
});
