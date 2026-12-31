import re
from datetime import datetime


EXPECTED_TYPES = {
    ".jpg": {"JPEG"},
    ".jpeg": {"JPEG"},
    ".png": {"PNG"},
    ".webp": {"WEBP"},
    ".heic": {"HEIC", "HEIF"},
    ".heif": {"HEIC", "HEIF"},
    ".pdf": {"PDF"},
    ".mp4": {"MP4"},
    ".mov": {"MOV"},

    # Audio file formats
    ".mp3": {"MP3"},
    ".wav": {"WAV"},
    ".m4a": {"M4A"},
    ".aac": {"AAC"},
    ".flac": {"FLAC"},
    ".ogg": {"OGG", "OPUS"},
    ".opus": {"OGG", "OPUS"},

    # Office document formats
    ".docx": {"DOCX"},
    ".xlsx": {"XLSX"},
    ".pptx": {"PPTX"}
}


def parse_timestamp(value):

    if not isinstance(value, str):
        return None

    value = value.strip()

    if not value or value.startswith("0000"):
        return None

    value = re.sub(
        r"^(\d{4}):(\d{2}):(\d{2})",
        r"\1-\2-\3",
        value
    )

    try:
        return datetime.fromisoformat(
            value.replace("Z", "+00:00")
        )

    except ValueError:
        return None


def assess_metadata(metadata):

    extension = metadata.get(
        "declared_extension", ""
    ).lower()

    detected_type = (
        metadata.get("detected_file_type")
        or ""
    ).upper()

    expected = EXPECTED_TYPES.get(extension)

    assessment = {
        "file_type_consistency": "NOT_VERIFIED",
        "modification_status": "NOT_DETERMINED",
        "software_inferences": {},
        "valid_timestamps": [],
        "unavailable_timestamps": [],
        "timestamp_comparisons": [],
        "findings": [],
        "warnings": [],
        "risk_score": 0
    }

    # File extension consistency

    if (
        expected
        and detected_type
        and detected_type != "UNKNOWN"
        and metadata.get("status") == "COMPLETED"
    ):

        if detected_type in expected:

            assessment["file_type_consistency"] = (
                "MATCH"
            )

            assessment["findings"].append(
                "Detected file type is compatible with its extension"
            )

        else:

            assessment["file_type_consistency"] = (
                "MISMATCH"
            )

            assessment["risk_score"] += 50

            assessment["warnings"].append(
                f"Extension {extension} does not match "
                f"detected content type {detected_type}"
            )

    # Validate timestamps

    for timestamp in metadata.get("timestamps", []):

        parsed = parse_timestamp(
            timestamp.get("value")
        )

        if parsed is None:

            assessment["unavailable_timestamps"].append(
                timestamp
            )

        else:

            assessment["valid_timestamps"].append({
                **timestamp,
                "normalized_value": parsed.isoformat(),
                "timezone_available": (
                    parsed.tzinfo is not None
                )
            })

    # Compare creation and modification dates
    # from the same metadata group.

    timestamps = {
        item["source"]: item
        for item in assessment["valid_timestamps"]
    }

    for source, created in timestamps.items():

        group, tag = source.split(":", 1)

        pairs = {
            "CreateDate": "ModifyDate",
            "CreationDate": "ModificationDate",
            "MediaCreateDate": "MediaModifyDate",
            "TrackCreateDate": "TrackModifyDate"
        }

        if tag not in pairs:
            continue

        modified = timestamps.get(
            f"{group}:{pairs[tag]}"
        )

        if not modified:
            continue

        created_date = parse_timestamp(
            created["value"]
        )

        modified_date = parse_timestamp(
            modified["value"]
        )

        if (
            created_date.tzinfo is None
            or modified_date.tzinfo is None
        ):
            comparison = "TIMEZONE_UNVERIFIED"

        elif modified_date > created_date:
            comparison = "LATER_MODIFICATION_REPORTED"

        elif modified_date == created_date:
            comparison = "TIMESTAMPS_IDENTICAL"

        else:
            comparison = "TIMESTAMP_INCONSISTENCY"

        assessment["timestamp_comparisons"].append({
            "source": group,
            "created": created["value"],
            "modified": modified["value"],
            "result": comparison
        })

    comparisons = {
        item["result"]
        for item in assessment["timestamp_comparisons"]
    }

    if "TIMESTAMP_INCONSISTENCY" in comparisons:

        assessment["modification_status"] = (
            "TIMESTAMP_INCONSISTENCY"
        )

        assessment["warnings"].append(
            "Reported modification date precedes creation date"
        )

    elif "LATER_MODIFICATION_REPORTED" in comparisons:

        assessment["modification_status"] = (
            "LATER_MODIFICATION_REPORTED"
        )

        assessment["findings"].append(
            "Metadata reports modification after creation"
        )

    elif comparisons == {"TIMESTAMPS_IDENTICAL"}:

        assessment["modification_status"] = (
            "TIMESTAMPS_IDENTICAL"
        )

        assessment["findings"].append(
            "Creation and modification timestamps are identical"
        )

    # Infer software and operating system.

    software = metadata.get(
        "software_information", {}
    )

    for source, value in software.items():

        value = str(value)

        if "Linux x86_64" in value:

            assessment["software_inferences"][
                "operating_system"
            ] = {
                "value": "Linux",
                "source": source,
                "trust": "METADATA_INFERENCE"
            }

            assessment["software_inferences"][
                "architecture"
            ] = {
                "value": "x86_64",
                "source": source,
                "trust": "METADATA_INFERENCE"
            }

        elif "Windows NT" in value:

            assessment["software_inferences"][
                "operating_system"
            ] = {
                "value": "Windows",
                "source": source,
                "trust": "METADATA_INFERENCE"
            }

        elif "Macintosh" in value:

            assessment["software_inferences"][
                "operating_system"
            ] = {
                "value": "macOS",
                "source": source,
                "trust": "METADATA_INFERENCE"
            }

        chrome = re.search(
            r"Chrome/([\d.]+)",
            value
        )

        if chrome:

            assessment["software_inferences"][
                "browser_engine"
            ] = {
                "value": (
                    "Chrome-compatible "
                    + chrome.group(1)
                ),
                "source": source,
                "trust": "METADATA_INFERENCE"
            }

    assessment["limitations"] = [
        "Metadata timestamps are not independently verified.",
        "Identical timestamps do not prove absence of editing.",
        "Later modification dates do not prove malicious tampering.",
        "Software metadata does not identify a unique physical device.",
        "File type consistency does not prove file authenticity."
    ]

    return assessment
