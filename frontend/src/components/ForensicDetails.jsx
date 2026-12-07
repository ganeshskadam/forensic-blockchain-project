import { useState } from "react";
import ReportSection from "./ReportSection";
import AdvancedMetadata from "./AdvancedMetadata";
import OfficeForensics from "./OfficeForensics";
import DocumentForensics from "./DocumentForensics";
import AudioForensics from "./AudioForensics";


function Findings({ title, values }) {
  if (!Array.isArray(values) || values.length === 0) {
    return null;
  }

  return (
    <div className="forensic-findings">
      <span>{title}</span>

      {values.map((value, index) => (
        <div key={index}>• {String(value)}</div>
      ))}
    </div>
  );
}

function Metric({ label, value }) {
  const normalized = String(value ?? "")
    .toUpperCase()
    .replaceAll(" ", "_");

  const statusColors = {
    LOW: "good",
    MATCH: "good",
    NO_OBVIOUS_ISSUES_DETECTED: "good",
    MEDIUM: "warning",
    REVIEW_REQUIRED: "warning",
    HIGH: "danger",
    MISMATCH: "danger",
    SUSPICIOUS: "danger"
  };

  const tone = statusColors[normalized] || "";

  return (
    <div className={`forensic-metric ${tone ? `metric-${tone}` : ""}`}>
      <span>{label}</span>
      <strong>{value ?? "N/A"}</strong>
    </div>
  );
}

export default function ForensicDetails({ evidence }) {
  const [command, setCommand] = useState(null);

  const details = evidence?.ai_details;

  if (!details) {
    return (
      <div className="forensic-empty">
        Forensic analysis details are not available.
      </div>
    );
  }

  const forensic = details.forensic_analysis || {};
  const synthetic = details.synthetic_screening || {};
  const metadata = forensic.metadata || {};

  const targetSamples = metadata.target_sample_count;

  const samplingSuccess =
    Number.isFinite(targetSamples) &&
    targetSamples > 0 &&
    Number.isFinite(metadata.sampled_frames)
      ? Math.min(
          100,
          metadata.sampled_frames / targetSamples * 100
        ).toFixed(2)
      : null;

  const frameCoverage =
    Number.isFinite(metadata.frame_sampling_coverage_percent)
      ? Math.max(
          0,
          Math.min(
            100,
            metadata.frame_sampling_coverage_percent
          )
        )
      : null;

  const confidenceAvailable =
    details.confidence_available === true &&
    evidence.ai_confidence != null &&
    Number.isFinite(Number(evidence.ai_confidence));

  const syntheticAvailable =
    synthetic.result &&
    synthetic.result !== "NOT_AVAILABLE";

  const signals = [
    ...(Array.isArray(forensic.forensic_signals)
      ? forensic.forensic_signals : []),

    ...(Array.isArray(forensic.forensic_indicators)
      ? forensic.forensic_indicators : [])
  ];

  const limitations = [...new Set([
    ...(details.limitations || []),
    ...(forensic.limitations || []),
    ...(synthetic.limitations || [])
  ])];

  return (
    <div className="forensic-details-panel">

      <div className="report-toolbar">

        <span>FORENSIC REPORT SECTIONS</span>

        <div className="report-toolbar-actions">

          <button
            type="button"
            onClick={() => setCommand({ open: true })}
          >
            Expand All
          </button>

          <button
            type="button"
            onClick={() => setCommand({ open: false })}
          >
            Collapse All
          </button>

        </div>

      </div>

      <ReportSection
        title="Risk Assessment"
        defaultOpen={true}
        command={command}
      >

      <div className="forensic-metrics">

        <Metric
          label="RISK LEVEL"
          value={details.risk_level || "UNKNOWN"}
        />

        <Metric
          label="RISK SCORE"
          value={
            details.risk_score != null
              ? `${details.risk_score}/100`
              : "N/A"
          }
        />

        <Metric
          label="MODEL CONFIDENCE"
          value={
            confidenceAvailable
              ? `${Number(evidence.ai_confidence).toFixed(0)}%`
              : "Not available"
          }
        />

        <Metric
          label="ANALYSIS METHOD"
          value="Heuristic screening"
        />

      </div>

      {evidence.ai_model && (
        <Metric
          label="ENGINE"
          value={evidence.ai_model}
        />
      )}

      </ReportSection>

      {forensic.type === "video" && (
        <ReportSection
          title="Video Forensic Analysis"
          command={command}
        >
        <div className="forensic-section">

          <h4>VIDEO FORENSICS</h4>

          <div className="forensic-metrics">

            <Metric
              label="DURATION"
              value={
                metadata.duration_seconds != null
                  ? `${Number(metadata.duration_seconds).toFixed(2)} sec`
                  : "N/A"
              }
            />

            <Metric
              label="RESOLUTION"
              value={
                metadata.opencv_width &&
                metadata.opencv_height
                  ? `${metadata.opencv_width} × ${metadata.opencv_height}`
                  : "N/A"
              }
            />

            <Metric
              label="FRAME RATE"
              value={
                metadata.opencv_fps != null
                  ? `${metadata.opencv_fps} FPS`
                  : "N/A"
              }
            />

            <Metric
              label="TOTAL FRAMES"
              value={metadata.opencv_frame_count}
            />

            <Metric
              label="SAMPLING METHOD"
              value={
                metadata.sampling_method ===
                "ADAPTIVE_UNIFORM_SAMPLING"
                  ? "Adaptive uniform sampling"
                  : metadata.sampling_method || "Not recorded"
              }
            />

            <Metric
              label="TARGET SAMPLES"
              value={targetSamples}
            />

            <Metric
              label="SAMPLED FRAMES"
              value={metadata.sampled_frames}
            />

            <Metric
              label="SAMPLING SUCCESS"
              value={
                samplingSuccess != null
                  ? `${samplingSuccess}%`
                  : "N/A"
              }
            />

            <Metric
              label="FAILED FRAMES"
              value={metadata.failed_sampled_frames}
            />

            <Metric
              label="FRAME COVERAGE"
              value={
                metadata.frame_sampling_coverage_percent != null
                  ? `${metadata.frame_sampling_coverage_percent}%`
                  : "N/A"
              }
            />

            <Metric
              label="VIDEO CODEC"
              value={metadata.video_streams?.[0]?.codec}
            />

          </div>

          {frameCoverage != null && (
            <div className="forensic-coverage">

              <div className="forensic-coverage-header">
                <span>FRAME SAMPLING COVERAGE</span>
                <strong>{frameCoverage.toFixed(2)}%</strong>
              </div>

              <div
                className="forensic-coverage-track"
                role="progressbar"
                aria-label="Frame sampling coverage"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={frameCoverage}
              >
                <div
                  className="forensic-coverage-fill"
                  style={{ width: `${frameCoverage}%` }}
                />
              </div>

              <div className="forensic-coverage-note">
                {metadata.sampled_frames ?? 0} of{" "}
                {metadata.opencv_frame_count ?? "unknown"}{" "}
                reported frames examined.
                Sampling coverage is not detection accuracy.
              </div>

            </div>
          )}
        </div>
        </ReportSection>
      )}

      <AudioForensics
        forensic={forensic}
        command={command}
      />

      {["pdf", "text"].includes(forensic.type) && (
        <ReportSection
          title="Document Forensic Analysis"
          command={command}
        >
          <DocumentForensics forensic={forensic} />
        </ReportSection>
      )}

      <OfficeForensics
        forensic={forensic}
        command={command}
      />

      <AdvancedMetadata
        forensic={forensic}
        command={command}
      />

      {forensic.format && (
        <ReportSection
          title="Image Forensic Analysis"
          command={command}
        >
        <div className="forensic-section">

          <h4>IMAGE FORENSICS</h4>

          <div className="forensic-metrics">

            <Metric
              label="FORMAT"
              value={forensic.format}
            />

            <Metric
              label="RESOLUTION"
              value={
                forensic.width && forensic.height
                  ? `${forensic.width} × ${forensic.height}`
                  : "N/A"
              }
            />

            <Metric
              label="CHANNELS"
              value={forensic.channels}
            />

            <Metric
              label="PIXEL VARIATION"
              value={
                forensic.pixel_statistics?.standard_deviation
              }
            />

          </div>
        </div>
        </ReportSection>
      )}

      {synthetic.result && (
        <ReportSection
          title="Synthetic Content Screening"
          command={command}
        >
        <div className="forensic-section">

          <h4>SYNTHETIC CONTENT SCREENING</h4>

          <Metric
            label="SCREENING RESULT"
            value={synthetic.result.replaceAll("_", " ")}
          />

          <Metric
            label="HEURISTIC INDICATOR SCORE"
            value={
              syntheticAvailable && synthetic.score != null
                ? `${synthetic.score}/100`
                : "Not available"
            }
          />

          <Findings
            title="SYNTHETIC INDICATORS"
            values={synthetic.indicators}
          />

        </div>
        </ReportSection>
      )}

      <ReportSection
        title="Forensic Findings and Warnings"
        defaultOpen={Boolean(forensic.warnings?.length)}
        command={command}
      >

      <Findings
        title="FORENSIC SIGNALS"
        values={[...new Set(signals)]}
      />

      <Findings
        title="WARNINGS"
        values={forensic.warnings}
      />

      <Findings
        title="ASSESSMENT REASONS"
        values={details.reasons}
      />

      </ReportSection>

      <section className="permanent-forensic-limitations">

        <h4>Forensic Limitations</h4>

      <Findings
        title="LIMITATIONS"
        values={limitations}
      />

      <div className="forensic-disclaimer">
        Preliminary forensic screening does not prove
        authenticity, manipulation or AI generation.
      </div>

      </section>

    </div>
  );
}
