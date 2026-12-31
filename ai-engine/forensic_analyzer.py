import subprocess
import sys
import json
import hashlib
import mimetypes
from pathlib import Path

from PIL import Image, ExifTags
import cv2
import numpy as np
from pillow_heif import register_heif_opener

register_heif_opener()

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
        if image.width * image.height > 32_000_000:
            image.close()
            raise ValueError("Still image exceeds the 32 MP safety limit")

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
        # Convert Pillow-decoded image to OpenCV format.
        # Supports HEIC/HEIF as well as JPG and PNG.
        rgb_image = np.array(image.convert("RGB"))
        cv_image = cv2.cvtColor(
            rgb_image,
            cv2.COLOR_RGB2BGR
        )

        if cv_image is None:
            result["forensic_indicators"].append(
                "Image could not be decoded by OpenCV"
            )
        else:
            result["forensic_indicators"].append(
                "Image successfully decoded"
            )

        image.close()
        del rgb_image, cv_image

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

        result["forensic_analysis"] = {
            "forensic_signals": [],
            "warnings": [
                "Image could not be decoded or analyzed"
            ],
            "synthetic_screening": {
                "result": "NOT_AVAILABLE",
                "score": 0,
                "confidence": 0,
                "confidence_available": False
            }
        }

        result["assessment"] = assess_image(
            result["forensic_analysis"]
        )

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

def analyze_video(file_path):
    """
    Perform preliminary forensic analysis of a video file.

    Uses ffprobe for container/stream metadata and OpenCV
    for basic frame validation and sampling.

    This is a screening tool and does not prove authenticity
    or manipulation.
    """

    path = Path(file_path)
    video_streams = []
    audio_streams = []
    probe_success = False

    result = {
        "type": "video",
        "metadata": {},
        "forensic_indicators": [],
        "warnings": [],
        "limitations": [
            "This is a preliminary video forensic screening.",
            "Metadata and codec information do not prove authenticity.",
            "Frame sampling is heuristic and does not prove manipulation.",
            "Additional forensic examination may be required."
        ]
    }

    # --------------------------------------------------
    # FFprobe metadata
    # --------------------------------------------------

    try:
        command = [
            "ffprobe",
            "-protocol_whitelist", "file",
            "-v",
            "quiet",
            "-show_entries",
            (
                "format=format_name,format_long_name,"
                "duration,size,bit_rate:"
                "stream=index,codec_type,codec_name,"
                "codec_long_name,width,height,"
                "r_frame_rate,avg_frame_rate,nb_frames,"
                "sample_rate,channels"
            ),
            "-of",
            "json",
            str(path)
        ]

        process = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=30
        )

        if process.returncode != 0:
            raise RuntimeError(
                process.stderr.strip()
                or "ffprobe failed"
            )

        probe = json.loads(process.stdout)

        format_data = probe.get("format", {})
        streams = probe.get("streams", [])

        result["metadata"]["container"] = (
            format_data.get("format_name")
        )

        result["metadata"]["container_long_name"] = (
            format_data.get("format_long_name")
        )

        result["metadata"]["duration_seconds"] = (
            float(format_data["duration"])
            if format_data.get("duration")
            else None
        )

        result["metadata"]["size_bytes"] = (
            int(format_data["size"])
            if format_data.get("size")
            else path.stat().st_size
        )

        if format_data.get("bit_rate"):
            result["metadata"]["bitrate"] = int(
                format_data["bit_rate"]
            )

        video_streams = [
            stream
            for stream in streams
            if stream.get("codec_type") == "video"
        ]

        audio_streams = [
            stream
            for stream in streams
            if stream.get("codec_type") == "audio"
        ]

        result["metadata"]["video_stream_count"] = len(
            video_streams
        )

        result["metadata"]["audio_stream_count"] = len(
            audio_streams
        )

        result["metadata"]["video_streams"] = []
        result["metadata"]["audio_streams"] = []

        for stream in video_streams:
            result["metadata"]["video_streams"].append({
                "index": stream.get("index"),
                "codec": stream.get("codec_name"),
                "codec_long_name": stream.get(
                    "codec_long_name"
                ),
                "width": stream.get("width"),
                "height": stream.get("height"),
                "frame_rate": stream.get(
                    "avg_frame_rate"
                ),
                "reported_frame_count": stream.get(
                    "nb_frames"
                )
            })

        for stream in audio_streams:
            result["metadata"]["audio_streams"].append({
                "index": stream.get("index"),
                "codec": stream.get("codec_name"),
                "sample_rate": stream.get(
                    "sample_rate"
                ),
                "channels": stream.get(
                    "channels"
                )
            })

        probe_success = True

        result["forensic_indicators"].append(
            "Video successfully analyzed with ffprobe"
        )

        if video_streams:
            result["forensic_indicators"].append(
                "Video stream detected"
            )

        if audio_streams:
            result["forensic_indicators"].append(
                "Audio stream detected"
            )
        else:
            result["forensic_indicators"].append(
                "No audio stream detected"
            )

    except Exception as e:
        result["warnings"].append(
            f"Video metadata analysis failed"
        )

    # --------------------------------------------------
    # OpenCV frame validation
    # --------------------------------------------------

    capture = cv2.VideoCapture(str(path))

    if not capture.isOpened():
        result["warnings"].append(
            "OpenCV could not open the video"
        )

        capture.release()

        result["assessment_data"] = {
            "result": "REVIEW_REQUIRED",
            "overall_result": "REVIEW_REQUIRED",
            "confidence": 0,
            "confidence_available": False,
            "risk_score": 50,
            "risk_level": "MEDIUM",
            "reasons": [
                "Video could not be decoded by OpenCV"
            ],
            "limitations": result["limitations"]
        }

        return result

    result["forensic_indicators"].append(
        "Video successfully opened by OpenCV"
    )

    frame_count = int(
        capture.get(cv2.CAP_PROP_FRAME_COUNT)
    )

    fps = float(
        capture.get(cv2.CAP_PROP_FPS)
    )

    width = int(
        capture.get(cv2.CAP_PROP_FRAME_WIDTH)
    )

    height = int(
        capture.get(cv2.CAP_PROP_FRAME_HEIGHT)
    )

    result["metadata"]["opencv_frame_count"] = (
        frame_count
    )

    result["metadata"]["opencv_fps"] = (
        round(fps, 4)
        if fps > 0
        else None
    )

    result["metadata"]["opencv_width"] = width
    result["metadata"]["opencv_height"] = height

    # --------------------------------------------------
    # Sample frames
    # --------------------------------------------------


    sampled_frames = 0
    failed_frames = 0

    brightness_values = []
    variation_values = []
    frame_difference_values = []
    previous_small_gray = None

    if frame_count > 0:

        # Adaptive sampling based on video duration.
        duration = result["metadata"].get(
            "duration_seconds"
        )

        if duration is None or not np.isfinite(duration) or duration <= 0:
            duration = (
                frame_count / fps
                if np.isfinite(fps) and fps > 0
                else None
            )

        if duration is None:
            target_samples = 60
        elif duration <= 10:
            target_samples = 20
        elif duration <= 30:
            target_samples = 30
        elif duration <= 60:
            target_samples = 60
        elif duration <= 300:
            target_samples = 120
        else:
            target_samples = 300

        target_samples = min(
            frame_count,
            target_samples
        )

        sample_positions = sorted(set(
            np.linspace(
                0,
                frame_count - 1,
                num=target_samples,
                dtype=int
            ).tolist()
        ))

        result["metadata"]["sampling_method"] = (
            "ADAPTIVE_UNIFORM_SAMPLING"
        )

        result["metadata"]["target_sample_count"] = (
            len(sample_positions)
        )

        result["metadata"]["sampled_frame_positions"] = (
            sample_positions
        )

        for position in sample_positions:

            seek_success = capture.set(
                cv2.CAP_PROP_POS_FRAMES,
                position
            )

            if not seek_success:
                failed_frames += 1
                continue

            success, frame = capture.read()

            if not success or frame is None:
                failed_frames += 1
                continue

            sampled_frames += 1

            gray = cv2.cvtColor(
                frame,
                cv2.COLOR_BGR2GRAY
            )

            # Coarse visual difference screening
            small_gray = cv2.resize(
                gray,
                (64, 64),
                interpolation=cv2.INTER_AREA
            )

            if previous_small_gray is not None:
                frame_difference = float(
                    cv2.absdiff(
                        previous_small_gray,
                        small_gray
                    ).mean()
                )

                frame_difference_values.append(
                    round(frame_difference, 4)
                )

            previous_small_gray = small_gray

            brightness_values.append(
                float(gray.mean())
            )

            variation_values.append(
                float(gray.std())
            )

    capture.release()

    result["metadata"]["sampled_frames"] = sampled_frames
    result["metadata"]["failed_sampled_frames"] = failed_frames

    result["metadata"]["frame_difference_values"] = (
        frame_difference_values
    )

    if frame_difference_values:
        result["forensic_indicators"].append(
            "Coarse visual difference screening between sampled frames completed"
        )

    if sampled_frames > 0:

        result["metadata"]["sample_brightness"] = [
            round(value, 4)
            for value in brightness_values
        ]

        result["metadata"]["sample_pixel_variation"] = [
            round(value, 4)
            for value in variation_values
        ]

        result["forensic_indicators"].append(
            f"Successfully decoded {sampled_frames} sampled frame(s)"
        )

    if failed_frames > 0:
        result["warnings"].append(
            f"{failed_frames} sampled frame(s) could not be decoded"
        )


    # --------------------------------------------------
    # Basic consistency checks
    # --------------------------------------------------

    if frame_count <= 0:
        result["warnings"].append(
            "Video reports zero frames"
        )

    if fps <= 0:
        result["warnings"].append(
            "Video frame rate could not be determined"
        )

    if width <= 0 or height <= 0:
        result["warnings"].append(
            "Video dimensions could not be determined"
        )

    # --------------------------------------------------
    # Preliminary risk assessment data
    # --------------------------------------------------

    risk_score = 0
    reasons = []

    if not probe_success:
        risk_score += 30
        reasons.append(
            "Video metadata could not be verified"
        )

    elif len(video_streams) == 0:
        risk_score += 50
        reasons.append(
            "No valid video stream detected"
        )


    if sampled_frames == 0:
        risk_score += 50
        reasons.append(
            "No video frames could be sampled successfully"
        )

    elif failed_frames > 0:
        failure_ratio = (
            failed_frames /
            (failed_frames + sampled_frames)
        )

        if failure_ratio >= 0.5:
            risk_score += 30
            reasons.append(
                "A significant portion of sampled frames failed decoding"
            )
        else:
            risk_score += 10
            reasons.append(
                "Some sampled frames failed decoding"
            )

    risk_score = max(
        0,
        min(100, risk_score)
    )

    if risk_score >= 60:
        assessment_result = "SUSPICIOUS"
        risk_level = "HIGH"

    elif risk_score >= 30:
        assessment_result = "REVIEW_REQUIRED"
        risk_level = "MEDIUM"

    else:
        assessment_result = (
            "NO_OBVIOUS_MANIPULATION_DETECTED"
        )
        risk_level = "LOW"

    # No calibrated authenticity model is available.
    # Confidence remains unavailable.
    confidence = 0

    frame_coverage = (
        round(
            min(100, sampled_frames / frame_count * 100),
            2
        )
        if frame_count > 0
        else 0
    )

    result["metadata"]["frame_sampling_coverage_percent"] = (
        frame_coverage
    )

    result["assessment_data"] = {
        "result": assessment_result,
        "overall_result": (
            assessment_result
            if risk_score >= 30
            else "NO_OBVIOUS_ISSUES_DETECTED"
        ),
        "confidence": confidence,
        "confidence_available": False,
        "risk_score": risk_score,
        "risk_level": risk_level,
        "reasons": reasons,
        "limitations": result["limitations"]
    }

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

    from fc_rules import kind_for
    kind = kind_for(path)
    if kind == "audio" or (kind is None and mime_type.startswith("audio/")):
        from audio_forensics import analyze_audio

        result["analysis"] = analyze_audio(path)

    elif kind == "image" or (kind is None and mime_type.startswith("image/")):
        result["analysis"] = analyze_image(path)

    elif kind == "video" or (kind is None and mime_type.startswith("video/")):
        result["analysis"] = analyze_video(path)

    elif path.suffix.lower() in (
        ".docx",
        ".xlsx",
        ".pptx"
    ):
        from office_forensics import analyze_office_document

        result["analysis"] = analyze_office_document(path)

    elif kind == "pdf" or mime_type == "application/pdf":
        from document_forensics import analyze_pdf_document
        result["analysis"] = analyze_pdf_document(path)

    elif (
        mime_type.startswith("text/")
        or mime_type == "application/json"
        or kind == "text"
    ):
        from document_forensics import analyze_text_document
        result["analysis"] = analyze_text_document(path)

    else:
        result["analysis"] = {
            "type": "unknown",
            "forensic_indicators": [
                "File type not currently supported"
            ]
        }

    from advanced_forensics import integrate_advanced_forensics

    return integrate_advanced_forensics(
        result,
        path
    )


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
