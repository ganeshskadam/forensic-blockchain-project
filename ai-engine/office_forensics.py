from pathlib import Path
from zipfile import ZipFile
from defusedxml import ElementTree as ET

from document_forensics import (
    create_result,
    complete_assessment
)

MAX_FILE_SIZE = 20 * 1024 * 1024
MAX_UNCOMPRESSED_SIZE = 100 * 1024 * 1024
MAX_ENTRY_SIZE = 20 * 1024 * 1024
MAX_ENTRIES = 5000

FORMATS = {
    ".docx": "word/document.xml",
    ".xlsx": "xl/workbook.xml",
    ".pptx": "ppt/presentation.xml"
}


def local_name(tag):
    return tag.rsplit("}", 1)[-1]


def analyze_office_document(file_path):

    path = Path(file_path)

    result = create_result("office")

    metadata = result["metadata"]
    warnings = result["warnings"]
    signals = result["forensic_indicators"]

    risk = 0
    reasons = []

    metadata["format"] = path.suffix.upper().lstrip(".")
    metadata["structure_valid"] = False

    result["limitations"].extend([
        "Office metadata is editable and unverified.",
        "Revision numbers do not represent complete editing history.",
        "Digital signature presence does not establish signature validity.",
        "External links and macros are not executed.",
        "Structural screening is not malware detection.",
        "Document rendering and content authenticity are not verified."
    ])

    try:

        metadata["size_bytes"] = path.stat().st_size

        if path.stat().st_size > MAX_FILE_SIZE:
            raise ValueError("File exceeds screening size limit")

        required_part = FORMATS.get(path.suffix.lower())

        if not required_part:
            raise ValueError("Unsupported Office format")

        with ZipFile(path, "r") as archive:

            entries = archive.infolist()
            names = set(archive.namelist())

            if len(entries) > MAX_ENTRIES:
                raise ValueError("Too many archive entries")

            if len(names) != len(entries):
                raise ValueError("Duplicate archive entries")

            total_size = sum(
                item.file_size for item in entries
            )

            if total_size > MAX_UNCOMPRESSED_SIZE:
                raise ValueError("Archive expansion limit exceeded")

            for item in entries:

                if item.file_size > MAX_ENTRY_SIZE:
                    raise ValueError("Archive entry exceeds size limit")

                if item.flag_bits & 1:
                    raise ValueError("Encrypted archive entry")

            metadata["archive_entry_count"] = len(entries)
            metadata["uncompressed_size_bytes"] = total_size

            required = {
                "[Content_Types].xml",
                "_rels/.rels",
                required_part
            }

            if not required.issubset(names):
                raise ValueError("Required Office parts are missing")

            if archive.testzip() is not None:
                raise ValueError("Archive CRC validation failed")

            signals.append("ZIP archive CRC validation passed")

            xml_parts = {}

            for name in names:

                if name.endswith((".xml", ".rels")):

                    xml_parts[name] = ET.fromstring(
                        archive.read(name)
                    )

            metadata["xml_parts_checked"] = len(xml_parts)

            expected_root = {
                ".docx": "document",
                ".xlsx": "workbook",
                ".pptx": "presentation"
            }[path.suffix.lower()]

            if local_name(
                xml_parts[required_part].tag
            ) != expected_root:

                raise ValueError("Unexpected main document structure")

            metadata["structure_valid"] = True

            signals.append("Required Office XML parts parsed successfully")

            # Core document properties

            properties = {
                "title": "title",
                "subject": "subject",
                "creator": "author",
                "lastModifiedBy": "last_modified_by",
                "created": "creation_date",
                "modified": "modification_date",
                "revision": "revision_number",
                "description": "description",
                "keywords": "keywords",
                "lastPrinted": "last_printed"
            }

            core = xml_parts.get("docProps/core.xml")

            if core is not None:

                for element in core:

                    key = properties.get(
                        local_name(element.tag)
                    )

                    if key:
                        metadata[key] = (
                            element.text or ""
                        )[:1000]

            # Application properties

            app = xml_parts.get("docProps/app.xml")

            app_properties = {
                "Application": "application",
                "AppVersion": "application_version",
                "Company": "company",
                "TotalTime": "reported_edit_time_minutes",
                "Pages": "reported_page_count",
                "Words": "reported_word_count"
            }

            if app is not None:

                for element in app:

                    key = app_properties.get(
                        local_name(element.tag)
                    )

                    if key:
                        metadata[key] = (
                            element.text or ""
                        )[:1000]

            # Embedded objects and active content

            metadata["embedded_media_count"] = sum(
                "/media/" in name and not name.endswith("/")
                for name in names
            )

            metadata["embedded_object_count"] = sum(
                "/embeddings/" in name and not name.endswith("/")
                for name in names
            )

            metadata["macro_indicators_present"] = any(
                "vbaproject" in name.lower()
                for name in names
            )

            metadata["signature_indicators_present"] = any(
                name.lower().startswith("_xmlsignatures/")
                and not name.endswith("/")
                for name in names
            )

            metadata["signature_validation"] = "NOT_PERFORMED"

            external_count = 0

            for name, root in xml_parts.items():

                if not name.endswith(".rels"):
                    continue

                for element in root:

                    if element.get(
                        "TargetMode", ""
                    ).lower() == "external":

                        external_count += 1

            metadata["external_relationship_count"] = external_count

            if metadata["macro_indicators_present"]:

                risk = max(risk, 30)

                warnings.append("VBA macro-related package parts detected")

                reasons.append("Macro indicators require examination")

            if external_count:

                warnings.append(
                    "External relationships detected; targets were not accessed"
                )

            if metadata["embedded_object_count"]:

                warnings.append("Embedded objects detected")

            # Word document screening

            if path.suffix.lower() == ".docx":

                root = xml_parts[required_part]

                metadata["paragraph_count"] = sum(
                    local_name(e.tag) == "p"
                    for e in root.iter()
                )

                metadata["table_count"] = sum(
                    local_name(e.tag) == "tbl"
                    for e in root.iter()
                )

                metadata["tracked_change_element_count"] = sum(
                    local_name(e.tag) in {
                        "ins", "del", "moveFrom", "moveTo",
                        "rPrChange", "pPrChange", "tblPrChange"
                    }
                    for e in root.iter()
                )

                if metadata["tracked_change_element_count"]:

                    from fc_rules.edits import tracked_dates
                    metadata.update(tracked_dates(root))
                    signals.append(
                        "Tracked change elements found in main document"
                    )

            # Excel workbook screening

            elif path.suffix.lower() == ".xlsx":

                root = xml_parts[required_part]

                sheets = [
                    e for e in root.iter()
                    if local_name(e.tag) == "sheet"
                ]

                metadata["sheet_count"] = len(sheets)

                metadata["hidden_sheet_count"] = sum(
                    e.get("state") in {"hidden", "veryHidden"}
                    for e in sheets
                )

                worksheets = [
                    root for name, root in xml_parts.items()
                    if name.startswith("xl/worksheets/")
                    and local_name(root.tag) == "worksheet"
                ]

                metadata["formula_element_count"] = sum(
                    local_name(e.tag) == "f"
                    for root in worksheets
                    for e in root.iter()
                )

                metadata["external_workbook_link_parts"] = sum(
                    name.startswith("xl/externalLinks/")
                    and name.endswith(".xml")
                    for name in names
                )

                if metadata["hidden_sheet_count"]:

                    signals.append("Hidden workbook sheets detected")

            # PowerPoint presentation screening

            elif path.suffix.lower() == ".pptx":

                root = xml_parts[required_part]

                metadata["slide_count"] = sum(
                    local_name(e.tag) == "sldId"
                    for e in root.iter()
                )

                slides = [
                    root for name, root in xml_parts.items()
                    if name.startswith("ppt/slides/")
                    and local_name(root.tag) == "sld"
                ]

                metadata["hidden_slide_count"] = sum(
                    root.get("show") in {"0", "false"}
                    for root in slides
                )

                metadata["notes_slide_count"] = sum(
                    name.startswith("ppt/notesSlides/")
                    and local_name(root.tag) == "notes"
                    for name, root in xml_parts.items()
                )

            if not reasons:

                reasons.append(
                    "No obvious issues in inspected Office package structures"
                )

    except Exception as error:

        risk = max(risk, 50)

        metadata["structure_valid"] = False

        warnings.append(
            f"Office screening incomplete: {type(error).__name__}"
        )

        reasons.append(
            "Office package could not be fully inspected"
        )

    return complete_assessment(
        result,
        risk,
        reasons
    )
