import json
import subprocess
from pathlib import Path


METADATA_TAGS = [
    "FileType",
    "OffsetTime",
    "OffsetTimeOriginal",
    "OffsetTimeDigitized",
    "ImageWidth",
    "ImageHeight",
    "ExifImageWidth",
    "ExifImageHeight",
    "HostComputer",
    "FirmwareVersion",
    "FileTypeExtension",
    "MIMEType",
    "CreateDate",
    "CreationDate",
    "ModifyDate",
    "ModificationDate",
    "DateTimeOriginal",
    "MetadataDate",
    "MediaCreateDate",
    "MediaModifyDate",
    "TrackCreateDate",
    "TrackModifyDate",
    "Creator",
    "CreatorTool",
    "DigitalSourceType",
    "Encoder",
    "Producer",
    "Software",
    "Application",
    "AppVersion",
    "Author",
    "LastModifiedBy",
    "RevisionNumber",
    "TotalEditTime",
    "Make",
    "Model",
    "CameraModelName",
    "SerialNumber",
    "DeviceManufacturer",
    "DeviceModelName",
    "OperatingSystem",
    "GPSLatitude",
    "GPSLongitude",
    "GPSAltitude",
    "Title",
    "PageCount",
    "PDFVersion",
    "Warning",
    "Error"
]


def extract_advanced_metadata(file_path):

    path = Path(file_path).resolve()

    result = {
        "status": "NOT_AVAILABLE",
        "engine": "ExifTool",
        "declared_extension": path.suffix.lower(),
        "detected_file_type": None,
        "detected_mime_type": None,
        "embedded_metadata": {},
        "filesystem_metadata": {},
        "software_information": {},
        "device_information": {},
        "document_information": {},
        "timestamps": [],
        "warnings": [],
        "limitations": [
            "Embedded metadata can be modified or removed.",
            "Metadata does not independently prove authorship.",
            "Software information does not identify a unique physical device.",
            "Filesystem timestamps may reflect copying or uploading."
        ]
    }

    try:

        command = [
            "exiftool",
            "-j",
            "-G1",
            "-a",
            "-s",
            "-FileModifyDate",
            "-FileInodeChangeDate"
        ]

        command.extend(
            f"-{tag}" for tag in METADATA_TAGS
        )

        command.append(str(path))

        process = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=30
        )

        records = json.loads(process.stdout)

        if not records:
            raise RuntimeError(
                "No metadata returned"
            )

        raw = records[0]

        embedded = {}

        for key, value in raw.items():

            if ":" not in key:
                continue

            group, tag = key.split(":", 1)

            if group == "System":
                result["filesystem_metadata"][key] = value
                continue

            if group in ("File", "ExifTool"):
                continue

            embedded[key] = value

        result["embedded_metadata"] = embedded

        result["detected_file_type"] = raw.get(
            "File:FileType"
        )

        result["detected_mime_type"] = raw.get(
            "File:MIMEType"
        )

        timestamp_tags = {
            "CreateDate",
            "CreationDate",
            "ModifyDate",
            "ModificationDate",
            "DateTimeOriginal",
            "MetadataDate",
            "MediaCreateDate",
            "MediaModifyDate",
            "TrackCreateDate",
            "TrackModifyDate"
        }

        software_tags = {
            "Creator",
            "CreatorTool",
            "Producer",
            "Software",
            "Application",
            "AppVersion",
            "OperatingSystem"
        }

        device_tags = {
            "Make",
            "Model",
            "CameraModelName",
            "SerialNumber",
            "DeviceManufacturer",
            "DeviceModelName"
        }

        document_tags = {
            "Author",
            "LastModifiedBy",
            "RevisionNumber",
            "TotalEditTime",
            "Title",
            "PageCount",
            "PDFVersion"
        }

        for key, value in embedded.items():

            tag = key.split(":", 1)[-1]

            if tag in timestamp_tags:

                result["timestamps"].append({
                    "source": key,
                    "type": tag,
                    "value": value,
                    "trust": "UNVERIFIED_METADATA"
                })

            if tag in software_tags:
                result["software_information"][key] = value

            if tag in device_tags:
                result["device_information"][key] = value

            if tag in document_tags:
                result["document_information"][key] = value

        for key, value in raw.items():

            if key.split(":")[-1] in ("Warning", "Error"):
                result["warnings"].append(str(value))

        if process.returncode != 0:
            result["status"] = "PARTIAL"
        elif result["detected_file_type"]:
            result["status"] = "COMPLETED"
        else:
            result["status"] = "PARTIAL"

    except Exception as error:

        result["status"] = "FAILED"

        result["warnings"].append(
            f"Metadata extraction failed: {error}"
        )

    return result
