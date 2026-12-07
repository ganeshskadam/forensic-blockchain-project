function Metric({ label, value }) {
  return (
    <div className="forensic-metric">
      <span>{label}</span>
      <strong>{value ?? "N/A"}</strong>
    </div>
  );
}

function BooleanStatus({ value }) {
  if (value === true) {
    return "Detected";
  }

  if (value === false) {
    return "Not detected";
  }

  return "Not inspected";
}

function ValidationStatus({ value }) {
  if (value === true) {
    return "Valid";
  }

  if (value === false) {
    return "Invalid";
  }

  return "Not inspected";
}

export default function DocumentForensics({
  forensic
}) {
  const metadata = forensic?.metadata || {};

  if (forensic?.type === "pdf") {
    return (
      <div className="forensic-section">

        <h4>PDF FORENSICS</h4>

        <div className="forensic-metrics">

          <Metric
            label="FORMAT"
            value={metadata.format}
          />

          <Metric
            label="PDF HEADER"
            value={metadata.pdf_header}
          />

          <Metric
            label="PAGE COUNT"
            value={metadata.page_count}
          />

          <Metric
            label="ENCRYPTED"
            value={
              metadata.encrypted === true
                ? "Yes"
                : metadata.encrypted === false
                  ? "No"
                  : "Not inspected"
            }
          />

          <Metric
            label="TITLE"
            value={metadata.title}
          />

          <Metric
            label="AUTHOR"
            value={metadata.author}
          />

          <Metric
            label="CREATOR"
            value={metadata.creator}
          />

          <Metric
            label="PRODUCER"
            value={metadata.producer}
          />

          <Metric
            label="CREATION DATE"
            value={metadata.creation_date}
          />

          <Metric
            label="MODIFICATION DATE"
            value={metadata.modification_date}
          />

        </div>

        <h4>PDF STRUCTURAL SCREENING</h4>

        <div className="forensic-metrics">

          <Metric
            label="JAVASCRIPT NAME TREE"
            value={
              <BooleanStatus
                value={metadata.javascript_name_tree}
              />
            }
          />

          <Metric
            label="EMBEDDED FILE TREE"
            value={
              <BooleanStatus
                value={metadata.embedded_files_name_tree}
              />
            }
          />

          <Metric
            label="OPEN ACTION"
            value={
              <BooleanStatus
                value={metadata.open_action_present}
              />
            }
          />

          <Metric
            label="ADDITIONAL ACTIONS"
            value={
              <BooleanStatus
                value={metadata.additional_actions_present}
              />
            }
          />

        </div>

        <div className="forensic-disclaimer">
          PDF structural screening is limited to
          selected document-level structures.
          Metadata does not prove authenticity.
        </div>

      </div>
    );
  }

  if (forensic?.type === "text") {
    return (
      <div className="forensic-section">

        <h4>TEXT FORENSICS</h4>

        <div className="forensic-metrics">

          <Metric
            label="FORMAT"
            value={metadata.format}
          />

          <Metric
            label="ENCODING"
            value={metadata.encoding?.toUpperCase()}
          />

          <Metric
            label="CHARACTER COUNT"
            value={metadata.character_count}
          />

          <Metric
            label="WORD COUNT"
            value={metadata.word_count}
          />

          <Metric
            label="LINE COUNT"
            value={metadata.line_count}
          />

          <Metric
            label="CONTROL CHARACTERS"
            value={metadata.control_character_count}
          />

        </div>

        {metadata.format === "JSON" && (
          <>
            <h4>JSON STRUCTURAL VALIDATION</h4>

            <div className="forensic-metrics">

              <Metric
                label="JSON STRUCTURE"
                value={
                  <ValidationStatus
                    value={metadata.json_valid}
                  />
                }
              />

              <Metric
                label="ROOT TYPE"
                value={metadata.json_root_type}
              />

            </div>
          </>
        )}

        {metadata.format === "CSV" && (
          <>
            <h4>CSV STRUCTURAL VALIDATION</h4>

            <div className="forensic-metrics">

              <Metric
                label="CSV STRUCTURE"
                value={
                  <ValidationStatus
                    value={metadata.csv_valid}
                  />
                }
              />

              <Metric
                label="TOTAL ROWS"
                value={metadata.csv_row_count}
              />

              <Metric
                label="COLUMN COUNTS"
                value={
                  Array.isArray(
                    metadata.csv_column_counts
                  )
                    ? metadata.csv_column_counts.join(", ")
                    : "N/A"
                }
              />

            </div>
          </>
        )}

        <div className="forensic-disclaimer">
          Valid document structure does not prove
          content originality or authenticity.
        </div>

      </div>
    );
  }

  return null;
}
