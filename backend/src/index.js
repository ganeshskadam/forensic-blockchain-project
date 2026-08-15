const express = require("express");
const cors = require("cors");
require("dotenv").config();

const casesRoutes = require("./routes/casesRoutes");
const evidenceRoutes = require("./routes/evidenceRoutes");

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/cases", casesRoutes);
app.use("/api/evidence", evidenceRoutes);

app.get("/", (req, res) => {
  res.json({
    message: "Forensic Evidence Management API running"
  });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
