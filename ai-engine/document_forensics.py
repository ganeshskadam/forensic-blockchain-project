import csv
import io
import json
from pathlib import Path

from pypdf import PdfReader


MAX_DOCUMENT_SIZE = 20 * 1024 * 1024


def create_result(document_type):
    return {
        "type": document_type,
        "metadata": {},
        "forensic_indicators": [],
        "warnings": [],
        "limitations": [
            "This is preliminary document forensic screening.",
            "Metadata can be modified and does not prove authenticity.",
            "Structural validation does not prove content originality.",
            "Additional forensic examination may be required."
        ]
    }


def complete_assessment(result, risk_score, reasons):

    risk_score = max(0, min(100, risk_score))

    if risk_score >= 60:
        risk_level = "HIGH"
        status = "SUSPICIOUS"

    elif risk_score >= 30:
        risk_level = "MEDIUM"
        status = "REVIEW_REQUIRED"

    else:
        risk_level = "LOW"
        status = "NO_OBVIOUS_ISSUES_DETECTED"

    result["assessment_data"] = {
        "result": status,
        "overall_result": status,
        "confidence": 0,
        "confidence_available": False,
        "risk_score": risk_score,
        "risk_level": risk_level,
        "reasons": reasons,
        "limitations": result["limitations"]
    }

    return result


def analyze_text_document(file_path):

    path = Path(file_path)
    result = create_result("text")

    metadata = result["metadata"]
    signals = result["forensic_indicators"]
    warnings = result["warnings"]

    risk_score = 0
    reasons = []

    metadata["format"] = path.suffix.upper().lstrip(".")
    metadata["size_bytes"] = path.stat().st_size

    try:

        if path.stat().st_size > MAX_DOCUMENT_SIZE:
            raise ValueError("Document exceeds screening size limit")

        raw = path.read_bytes()

        if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
            encoding = "utf-16"

        elif raw.startswith(b"\xef\xbb\xbf"):
            encoding = "utf-8-sig"

        else:
            encoding = "utf-8"

        content = raw.decode(encoding, errors="strict")

        metadata["encoding"] = encoding
        metadata["character_count"] = len(content)
        metadata["word_count"] = len(content.split())
        metadata["line_count"] = len(content.splitlines())

        signals.append("Text successfully decoded")

        control_count = sum(
            1 for char in content
            if (
                ord(char) < 32
                and char not in "\n\r\t"
            ) or 127 <= ord(char) <= 159
        )

        metadata["control_character_count"] = control_count

        if control_count > 0:
            risk_score += 30

            warnings.append(
                "Unexpected control characters detected"
            )

            reasons.append(
                "Text contains unusual control characters"
            )

        if not content.strip():
            risk_score += 30
            reasons.append("Document is empty")
            warnings.append("No text content detected")

        if path.suffix.lower() == ".json":

            try:
                def reject_constant(value):
                    raise ValueError(
                        f"Invalid JSON constant: {value}"
                    )

                parsed = json.loads(
                    content,
                    parse_constant=reject_constant
                )

                metadata["json_valid"] = True
                metadata["json_root_type"] = type(parsed).__name__

                signals.append("JSON structure is valid")

            except (ValueError, RecursionError):
                metadata["json_valid"] = False

                risk_score += 40
                reasons.append("Invalid JSON structure")
                warnings.append("JSON parsing failed")

        elif path.suffix.lower() == ".csv":

            try:
                reader = csv.reader(
                    io.StringIO(content),
                    strict=True
                )

                row_count = 0
                column_counts = set()

                for row in reader:
                    row_count += 1
                    column_counts.add(len(row))

                metadata["csv_valid"] = True
                metadata["csv_row_count"] = row_count
                metadata["csv_column_counts"] = sorted(
                    column_counts
                )

                signals.append("CSV structure parsed successfully")

                if len(column_counts) > 1:
                    risk_score += 10

                    warnings.append(
                        "CSV rows contain different column counts"
                    )

                    reasons.append(
                        "Inconsistent CSV column counts"
                    )

            except csv.Error:
                metadata["csv_valid"] = False

                risk_score += 40
                reasons.append("CSV parsing problem")
                warnings.append("CSV structure could not be parsed")

        if not reasons:
            reasons.append(
                "No obvious structural issues detected"
            )

    except Exception as error:

        risk_score = max(risk_score, 50)

        warnings.append(
            f"Text screening incomplete: {error}"
        )

        reasons.append(
            "Text document could not be fully analyzed"
        )

    return complete_assessment(
        result,
        risk_score,
        reasons
    )


def analyze_pdf_document(file_path):

    path = Path(file_path)
    result = create_result("pdf")

    metadata = result["metadata"]
    signals = result["forensic_indicators"]
    warnings = result["warnings"]

    risk_score = 0
    reasons = []

    metadata["format"] = "PDF"
    metadata["size_bytes"] = path.stat().st_size

    try:

        if path.stat().st_size > MAX_DOCUMENT_SIZE:
            raise ValueError("PDF exceeds screening size limit")

        with path.open("rb") as file:

            header = file.read(8)

            metadata["pdf_header"] = header.decode(
                "ascii",
                errors="replace"
            )

            if not header.startswith(b"%PDF-"):
                raise ValueError("Invalid PDF header")

            signals.append("Valid PDF header detected")

            file.seek(0)

            reader = PdfReader(
                file,
                strict=True
            )

            metadata["encrypted"] = reader.is_encrypted

            if reader.is_encrypted:

                warnings.append(
                    "PDF is encrypted; content inspection limited"
                )

                reasons.append(
                    "Encrypted PDF requires additional examination"
                )

                return complete_assessment(
                    result,
                    30,
                    reasons
                )

            metadata["page_count"] = len(reader.pages)

            signals.append(
                "PDF page structure parsed successfully"
            )

            info = reader.metadata or {}

            for key, name in [
                ("/Title", "title"),
                ("/Author", "author"),
                ("/Creator", "creator"),
                ("/Producer", "producer"),
                ("/CreationDate", "creation_date"),
                ("/ModDate", "modification_date")
            ]:

                value = info.get(key)

                metadata[name] = (
                    str(value)[:1000]
                    if value is not None
                    else None
                )

            root = reader.trailer["/Root"].get_object()

            names = root.get("/Names")

            names = (
                names.get_object()
                if names is not None
                else {}
            )

            metadata["javascript_name_tree"] = (
                "/JavaScript" in names
            )

            metadata["embedded_files_name_tree"] = (
                "/EmbeddedFiles" in names
            )

            metadata["open_action_present"] = (
                "/OpenAction" in root
            )

            metadata["additional_actions_present"] = (
                "/AA" in root
            )

            if metadata["javascript_name_tree"]:
                risk_score += 30

                warnings.append(
                    "Document JavaScript name tree detected"
                )

                reasons.append(
                    "PDF contains JavaScript-related structures"
                )

            if metadata["embedded_files_name_tree"]:
                warnings.append(
                    "Embedded file structure detected"
                )

            if metadata["open_action_present"]:
                warnings.append(
                    "Document open action detected"
                )

            if metadata["additional_actions_present"]:
                warnings.append(
                    "Document additional actions detected"
                )

            if metadata["page_count"] == 0:
                risk_score += 30
                reasons.append("PDF contains no pages")

            if not reasons:
                reasons.append(
                    "No obvious issues in inspected PDF structures"
                )

    except Exception as error:

        risk_score = max(risk_score, 50)

        warnings.append(
            f"PDF screening incomplete: {error}"
        )

        reasons.append(
            "PDF structure could not be fully analyzed"
        )

    result["limitations"].append(
        "PDF action checks are limited to selected document-level structures."
    )

    return complete_assessment(
        result,
        risk_score,
        reasons
    )
