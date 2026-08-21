import sys
import json
import hashlib
import mimetypes
from pathlib import Path

from PIL import Image, ExifTags
import cv2

from image_forensics import analyze_image as analyze_image_forensics
from forensic_assessment import assess_image

def calculate_sha256(file_path):
    sha256 = hashlib.sha256()

    with open(file_path, "rb") as f:
        while chunk := f.read(1024 * 1024):
            sha256.update(chunk)

    return sha256.hexdigest()


def detect_file_type(file_path):
    mime_type, _ = mimetypes.guess_type(file_path)

    if mime_type:
        return mime_type

    return "application/octet-stream"



def analyze_image(file_path):
    result = {
        "type": "image",
        "metadata": {},
        "forensic_indicators": []
    }

    try:
        image = Image.open(file_path)

        result["metadata"]["format"] = image.format
        result["metadata"]["width"] = image.width
        result["metadata"]["height"] = image.height
        result["metadata"]["mode"] = image.mode

        # Extract EXIF metadata
        exif_data = image.getexif()

        for tag_id, value in exif_data.items():
            tag_name = ExifTags.TAGS.get(
                tag_id,
                str(tag_id)
            )

            try:
                result["metadata"][tag_name] = str(value)
            except Exception:
                pass

        if exif_data:
            result["forensic_indicators"].append(
                "EXIF metadata present"
            )
        else:
            result["forensic_indicators"].append(
                "No EXIF metadata found"
            )

        # OpenCV image validation
        cv_image = cv2.imread(
            str(file_path)
        )

        if cv_image is None:
            result["forensic_indicators"].append(
                "Image could not be decoded by OpenCV"
            )
        else:
            result["forensic_indicators"].append(
                "Image successfully decoded"
            )

        # Advanced forensic analysis
        forensic_analysis = analyze_image_forensics(
            file_path
        )

        result["forensic_analysis"] = forensic_analysis

        # Preliminary forensic assessment
        assessment = assess_image(
            forensic_analysis
        )

        result["assessment"] = assessment

    except Exception as e:
        result["error"] = str(e)

    return result

def analyze_text(file_path):
    result = {
        "type": "text",
        "metadata": {},
        "forensic_indicators": []
    }

    try:
        with open(
            file_path,
            "r",
            encoding="utf-8",
            errors="replace"
        ) as f:
            content = f.read()

        result["metadata"]["character_count"] = len(
            content
        )

        result["metadata"]["line_count"] = len(
            content.splitlines()
        )

        result["metadata"]["word_count"] = len(
            content.split()
        )

        result["forensic_indicators"].append(
            "Text file successfully decoded"
        )

    except Exception as e:
        result["error"] = str(e)

    return result


def analyze_file(file_path):
    path = Path(file_path)

    if not path.exists():
        return {
            "error": "File does not exist"
        }

    if not path.is_file():
        return {
            "error": "Path is not a file"
        }

    file_size = path.stat().st_size
    mime_type = detect_file_type(path)
    sha256 = calculate_sha256(path)

    result = {
        "file_name": path.name,
        "file_size": file_size,
        "mime_type": mime_type,
        "sha256": sha256,
        "analysis": {}
    }

    if mime_type.startswith("image/"):
        result["analysis"] = analyze_image(path)

    elif mime_type.startswith("video/"):
        result["analysis"] = analyze_video(path)

    elif mime_type.startswith("text/"):
        result["analysis"] = analyze_text(path)

    else:
        result["analysis"] = {
            "type": "unknown",
            "forensic_indicators": [
                "File type not currently supported"
            ]
        }

    return result


def main():
    if len(sys.argv) != 2:
        print(
            "Usage: python forensic_analyzer.py <file>"
        )
        sys.exit(1)

    file_path = sys.argv[1]

    result = analyze_file(file_path)

    print(
        json.dumps(
            result,
            indent=2
        )
    )


if __name__ == "__main__":
    main()
