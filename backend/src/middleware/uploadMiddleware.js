const multer = require("multer");
const path = require("path");
const { randomUUID } = require("node:crypto");

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/evidence");
  },

  filename: (req, file, cb) => {
    const uniqueName =
      randomUUID() +
      path.extname(file.originalname);

    cb(null, uniqueName);
  }
});

const upload = multer({
  defParamCharset: "utf8",
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024 * 1024
  }
});

module.exports = upload;
