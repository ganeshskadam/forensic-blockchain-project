import ReportSection from "./ReportSection";

function Metric({ label, value }) {
  return (
    <div className="forensic-metric">
      <span>{label}</span>
      <strong>
        {value === undefined ||
         value === null ||
         value === ""
          ? "Not available"
          : value}
      </strong>
    </div>
  );
}

function detectionStatus(value) {
  if (value === true) return "Detected";
  if (value === false) return "Not detected";
  return "Not inspected";
}

function structureStatus(value) {
  if (value === true) return "Passed";
  if (value === false) return "Review required";
  return "Not inspected";
}

function formatDate(value) {
  if (!value) return "Not available";

  if (!/(Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    return `${value} (timezone unverified)`;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return (
    date.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    }) + " IST"
  );
}

export default function OfficeForensics({
  forensic,
  command
}) {
  if (forensic?.type !== "office") {
    return null;
  }

  const metadata = forensic.metadata || {};

  const format = metadata.format;

  const documentName = {
    DOCX: "Microsoft Word",
    XLSX: "Microsoft Excel",
    PPTX: "Microsoft PowerPoint"
  }[format] || "Office Document";

  return (
    <>
      <ReportSection
        title="Office Technical Information"
        command={command}
      >
        <div className="office-format-banner">
          <span
            className={
              `office-format-icon office-${format?.toLowerCase()}`
            }
          >
            {{
              DOCX: "W",
              XLSX: "X",
              PPTX: "P"
            }[format] || "O"}
          </span>

          <div>
            <strong>{documentName}</strong>
            <span>
              Office Open XML Forensic Screening
            </span>
          </div>
        </div>

        <div className="forensic-metrics">
          <Metric
            label="DECLARED FORMAT"
            value={format}
          />

          <Metric
            label="STRUCTURAL SCREENING"
            value={structureStatus(
              metadata.structure_valid
            )}
          />

          <Metric
            label="ARCHIVE ENTRIES"
            value={metadata.archive_entry_count}
          />

          <Metric
            label="XML PARTS CHECKED"
            value={metadata.xml_parts_checked}
          />

          <Metric
            label="UNCOMPRESSED SIZE"
            value={
              metadata.uncompressed_size_bytes != null
                ? `${(
                    metadata.uncompressed_size_bytes / 1024
                  ).toFixed(2)} KB`
                : null
            }
          />

          <Metric
            label="REPORTED APPLICATION"
            value={metadata.application}
          />

          <Metric
            label="APPLICATION VERSION"
            value={metadata.application_version}
          />

          <Metric
            label="REPORTED COMPANY"
            value={metadata.company}
          />
        </div>
      </ReportSection>

      <ReportSection
        title="Author and Modification Information"
        command={command}
      >
        <div className="forensic-metrics">
          <Metric
            label="DOCUMENT TITLE"
            value={metadata.title}
          />

          <Metric
            label="SUBJECT"
            value={metadata.subject}
          />

          <Metric
            label="REPORTED AUTHOR"
            value={metadata.author}
          />

          <Metric
            label="REPORTED LAST MODIFIED BY"
            value={metadata.last_modified_by}
          />

          <Metric
            label="REPORTED REVISION NUMBER"
            value={metadata.revision_number}
          />

          <Metric
            label="REPORTED EDIT TIME"
            value={
              metadata.reported_edit_time_minutes != null
                ? `${metadata.reported_edit_time_minutes} minutes`
                : null
            }
          />

          <Metric
            label="REPORTED CREATION DATE"
            value={formatDate(metadata.creation_date)}
          />

          <Metric
            label="REPORTED MODIFICATION DATE"
            value={formatDate(metadata.modification_date)}
          />

          <Metric
            label="KEYWORDS"
            value={metadata.keywords}
          />

          <Metric
            label="DESCRIPTION"
            value={metadata.description}
          />
        </div>

        <div className="forensic-disclaimer">
          Embedded author names, dates, revision numbers
          and editing durations are unverified metadata.
          They do not establish actual editing history
          or the identity of the original author.
        </div>
      </ReportSection>

      {format === "DOCX" && (
        <ReportSection
          title="Word Document Structure"
          command={command}
        >
          <div className="forensic-metrics">
            <Metric
              label="PARAGRAPH COUNT"
              value={metadata.paragraph_count}
            />

            <Metric
              label="TABLE COUNT"
              value={metadata.table_count}
            />

            <Metric
              label="REPORTED PAGE COUNT"
              value={metadata.reported_page_count}
            />

            <Metric
              label="REPORTED WORD COUNT"
              value={metadata.reported_word_count}
            />

            <Metric
              label="TRACKED CHANGE ELEMENTS"
              value={metadata.tracked_change_element_count}
            />
          </div>

          <div className="forensic-disclaimer">
            Tracked change elements may represent normal
            document editing. Their absence does not
            establish that a document was never edited.
          </div>
        </ReportSection>
      )}

      {format === "XLSX" && (
        <ReportSection
          title="Excel Workbook Structure"
          command={command}
        >
          <div className="forensic-metrics">
            <Metric
              label="TOTAL SHEETS"
              value={metadata.sheet_count}
            />

            <Metric
              label="HIDDEN SHEETS"
              value={metadata.hidden_sheet_count}
            />

            <Metric
              label="FORMULA ELEMENTS"
              value={metadata.formula_element_count}
            />

            <Metric
              label="EXTERNAL WORKBOOK LINK PARTS"
              value={metadata.external_workbook_link_parts}
            />
          </div>

          {metadata.hidden_sheet_count > 0 && (
            <div className="forensic-disclaimer">
              Hidden workbook sheets detected.
              Hidden sheets may contain additional
              information requiring examination.
              Their presence does not prove manipulation.
            </div>
          )}
        </ReportSection>
      )}

      {format === "PPTX" && (
        <ReportSection
          title="PowerPoint Presentation Structure"
          command={command}
        >
          <div className="forensic-metrics">
            <Metric
              label="TOTAL SLIDES"
              value={metadata.slide_count}
            />

            <Metric
              label="HIDDEN SLIDES"
              value={metadata.hidden_slide_count}
            />

            <Metric
              label="NOTES SLIDE PARTS"
              value={metadata.notes_slide_count}
            />
          </div>
        </ReportSection>
      )}

      <ReportSection
        title="Security and Embedded Content"
        command={command}
      >
        <div className="forensic-metrics">
          <Metric
            label="MACRO INDICATORS"
            value={detectionStatus(
              metadata.macro_indicators_present
            )}
          />

          <Metric
            label="DIGITAL SIGNATURE INDICATORS"
            value={detectionStatus(
              metadata.signature_indicators_present
            )}
          />

          <Metric
            label="SIGNATURE VALIDATION"
            value={
              metadata.signature_validation
                ?.replaceAll("_", " ")
            }
          />

          <Metric
            label="EXTERNAL RELATIONSHIPS"
            value={metadata.external_relationship_count}
          />

          <Metric
            label="EMBEDDED MEDIA"
            value={metadata.embedded_media_count}
          />

          <Metric
            label="EMBEDDED OBJECTS"
            value={metadata.embedded_object_count}
          />
        </div>

        <div className="forensic-disclaimer">
          Security indicators are based on selected
          Office package structures. This is not a
          complete malware scan or cryptographic
          signature verification.
        </div>
      </ReportSection>
    </>
  );
}
