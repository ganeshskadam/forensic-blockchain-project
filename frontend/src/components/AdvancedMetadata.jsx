import ReportSection from "./ReportSection";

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
      <strong>{value ?? "Not available"}</strong>
    </div>
  );
}

function readable(value) {
  return String(value ?? "Not available")
    .replaceAll("_", " ");
}

function findTag(data, tags) {
  for (const tag of tags) {
    const entry = Object.entries(data || {}).find(
      ([key]) => key.split(":").pop() === tag
    );

    if (entry) {
      return String(entry[1]);
    }
  }

  return null;
}

function formatTimestamp(item) {
  if (!item.timezone_available) {
    return `${item.value} (timezone unknown)`;
  }

  const date = new Date(item.normalized_value);

  if (Number.isNaN(date.getTime())) {
    return item.value;
  }

  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "medium"
  }) + " IST";
}

function MetadataGroup({ title, data }) {
  const entries = Object.entries(data || {});

  if (!entries.length) {
    return null;
  }

  return (
    <div className="forensic-section">
      <h4>{title}</h4>

      <div className="forensic-metrics">
        {entries.map(([key, value]) => (
          <Metric
            key={key}
            label={key}
            value={
              typeof value === "object"
                ? JSON.stringify(value)
                : String(value)
            }
          />
        ))}
      </div>
    </div>
  );
}

export default function AdvancedMetadata({ forensic, command }) {
  const metadata = forensic?.advanced_metadata;
  const assessment = forensic?.metadata_assessment;

  if (!metadata || !assessment) {
    return null;
  }

  const device = metadata.device_information || {};
  const software = metadata.software_information || {};
  const document = metadata.document_information || {};
  const embedded = metadata.embedded_metadata || {};
  const inferred = assessment.software_inferences || {};

  const timestamps = assessment.valid_timestamps || [];

  const unavailable =
    assessment.unavailable_timestamps || [];

  const findings = assessment.findings || [];

  const warnings = [
    ...(metadata.warnings || []),
    ...(assessment.warnings || [])
  ];

  const limitations = [
    ...new Set([
      ...(metadata.limitations || []),
      ...(assessment.limitations || [])
    ])
  ];

  const width = findTag(embedded, [
    "ExifImageWidth",
    "ImageWidth"
  ]);

  const height = findTag(embedded, [
    "ExifImageHeight",
    "ImageHeight"
  ]);

  const megapixels =
    Number(width) > 0 && Number(height) > 0
      ? (
          Number(width) *
          Number(height) /
          1000000
        ).toFixed(2) + " MP"
      : null;

  return (
    <div className="advanced-metadata">

      <h3>ADVANCED FORENSIC INTELLIGENCE</h3>

      <ReportSection
        title="File Content Verification"
        defaultOpen={false}
        command={command}
      >

        <div className="forensic-metrics">

          <Metric
            label="METADATA ENGINE"
            value={metadata.engine}
          />

          <Metric
            label="INSPECTION STATUS"
            value={readable(metadata.status)}
          />

          <Metric
            label="DECLARED EXTENSION"
            value={metadata.declared_extension}
          />

          <Metric
            label="DETECTED FILE TYPE"
            value={metadata.detected_file_type}
          />

          <Metric
            label="DETECTED MIME TYPE"
            value={metadata.detected_mime_type}
          />

          <Metric
            label="FILE TYPE CONSISTENCY"
            value={readable(
              assessment.file_type_consistency
            )}
          />

          <Metric
            label="STRUCTURAL RISK"
            value={
              forensic.structural_risk_score != null
                ? `${forensic.structural_risk_score}/100`
                : null
            }
          />

          <Metric
            label="METADATA RISK"
            value={
              forensic.metadata_risk_score != null
                ? `${forensic.metadata_risk_score}/100`
                : null
            }
          />

        </div>

      </ReportSection>

      <ReportSection
        title="Device and Software Information"
        defaultOpen={false}
        command={command}
      >

        <div className="forensic-metrics">

          <Metric
            label="DEVICE MANUFACTURER"
            value={findTag(device, [
              "Make",
              "DeviceManufacturer"
            ])}
          />

          <Metric
            label="DEVICE MODEL"
            value={findTag(device, [
              "Model",
              "CameraModelName",
              "DeviceModelName"
            ])}
          />

          <Metric
            label="SOFTWARE VERSION"
            value={findTag(software, [
              "Software",
              "AppVersion"
            ])}
          />

          <Metric
            label="OPERATING SYSTEM (INFERRED)"
            value={inferred.operating_system?.value}
          />

          <Metric
            label="ARCHITECTURE (INFERRED)"
            value={inferred.architecture?.value}
          />

          <Metric
            label="BROWSER (INFERRED)"
            value={inferred.browser_engine?.value}
          />

          <Metric
            label="CREATOR SOFTWARE / TOOL"
            value={findTag(software, [
              "CreatorTool",
              "Creator",
              "Application"
            ])}
          />

          <Metric
            label="PRODUCER"
            value={findTag(software, ["Producer"])}
          />

          <Metric
            label="DEVICE SERIAL (REPORTED)"
            value={findTag(device, ["SerialNumber"])}
          />

          {width && height && (
            <>
              <Metric
                label="IMAGE RESOLUTION"
                value={`${width} × ${height}`}
              />

              <Metric
                label="MEGAPIXELS"
                value={megapixels}
              />
            </>
          )}

        </div>

        <p className="forensic-disclaimer">
          Reported device metadata does not establish
          which physical device last edited the evidence.
        </p>

      </ReportSection>

      <ReportSection
        title="Document and Modification History"
        defaultOpen={false}
        command={command}
      >

        <div className="forensic-metrics">

          <Metric
            label="AUTHOR"
            value={findTag(document, ["Author"])}
          />

          <Metric
            label="LAST MODIFIED BY"
            value={findTag(document, [
              "LastModifiedBy"
            ])}
          />

          <Metric
            label="REVISION NUMBER"
            value={findTag(document, [
              "RevisionNumber"
            ])}
          />

          <Metric
            label="TOTAL EDITING TIME (REPORTED)"
            value={findTag(document, [
              "TotalEditTime"
            ])}
          />

          <Metric
            label="MODIFICATION STATUS"
            value={readable(
              assessment.modification_status
            )}
          />

          <Metric
            label="ACTUAL EDITING HISTORY"
            value="Not independently established"
          />

        </div>

      </ReportSection>

      <ReportSection
        title="Evidence Timestamp Timeline"
        defaultOpen={false}
        command={command}
      >

        {timestamps.length === 0 ? (
          <p className="forensic-disclaimer">
            No usable embedded timestamps found.
          </p>
        ) : (
          <div className="metadata-timeline">

            {timestamps.map((item, index) => (
              <div
                className="metadata-timeline-item"
                key={`${item.source}-${index}`}
              >

                <strong>{item.type}</strong>

                <span>{formatTimestamp(item)}</span>

                <small>
                  Source: {item.source}
                </small>

                <small>
                  Original: {item.value}
                </small>

                <small>
                  Trust: Unverified metadata
                </small>

              </div>
            ))}

          </div>
        )}

        {unavailable.length > 0 && (
          <p className="forensic-disclaimer">
            {unavailable.length} invalid or unavailable
            timestamp(s) excluded.
          </p>
        )}

      </ReportSection>

      <ReportSection
        title="Stored Filesystem Timestamps"
        command={command}
      >

      <MetadataGroup
        title="STORED FILE SYSTEM TIMESTAMPS"
        data={metadata.filesystem_metadata}
      />

      <p className="forensic-disclaimer">
        Stored filesystem timestamps may reflect
        uploading or copying rather than original editing.
      </p>

      </ReportSection>

      {findings.length > 0 && (
        <ReportSection
        title="Metadata Findings"
        defaultOpen={false}
        command={command}
      >

          {findings.map((item, index) => (
            <p key={index}>• {item}</p>
          ))}
        </ReportSection>
      )}

      {warnings.length > 0 && (
        <ReportSection
        title="Metadata Warnings"
        defaultOpen={true}
        command={command}
      >

          {warnings.map((item, index) => (
            <p
              className="metadata-warning"
              key={index}
            >
              • {item}
            </p>
          ))}
        </ReportSection>
      )}

      <ReportSection
        title="Metadata Limitations"
        defaultOpen={false}
        command={command}
      >

        {limitations.map((item, index) => (
          <p key={index}>• {item}</p>
        ))}

      </ReportSection>

    </div>
  );
}
