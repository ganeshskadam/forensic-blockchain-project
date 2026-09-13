const { spawn } = require("child_process");
const path = require("path");

const PROJECT_ROOT = path.resolve(__dirname, "../../..");

const PYTHON_PATH = path.join(
  PROJECT_ROOT,
  "forensic-ai",
  "bin",
  "python3"
);

const ANALYZER_PATH = path.join(
  PROJECT_ROOT,
  "ai-engine",
  "analyze_and_save.py"
);

function analyzeEvidence(evidenceId, filePath) {
  return new Promise((resolve, reject) => {

    // Always convert the evidence path to an absolute path.
    const absoluteFilePath = path.isAbsolute(filePath)
      ? filePath
      : path.resolve(
          PROJECT_ROOT,
          "backend",
          filePath
        );

    console.log(
      "Forensic AI file path:",
      absoluteFilePath
    );

    const python = spawn(
      PYTHON_PATH,
      [
        ANALYZER_PATH,
        evidenceId,
        absoluteFilePath
      ],
      {
        cwd: PROJECT_ROOT
      }
    );

    let stdout = "";
    let stderr = "";

    python.stdout.on("data", (data) => {
      stdout += data.toString();
    });

    python.stderr.on("data", (data) => {
      stderr += data.toString();
    });

    python.on("error", (error) => {
      reject(error);
    });

    python.on("close", (code) => {
      if (code !== 0) {
        return reject(
          new Error(
            `Forensic AI failed with code ${code}: ${
              stderr || stdout
            }`
          )
        );
      }

      resolve({
        success: true,
        output: stdout
      });
    });
  });
}

module.exports = {
  analyzeEvidence
};
