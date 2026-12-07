from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from pillow_heif import register_heif_opener

register_heif_opener()


def analyze_image(file_path):
    path = Path(file_path)

    result = {
        "format": None,
        "width": None,
        "height": None,
        "channels": None,
        "file_size": path.stat().st_size,
        "forensic_signals": [],
        "warnings": [],
        "synthetic_indicators": [],
    }

    # --------------------------------------------------
    # PIL validation
    # --------------------------------------------------

    with Image.open(path) as image:
        result["format"] = image.format
        result["width"] = image.width
        result["height"] = image.height
        result["channels"] = len(image.getbands())

        # Metadata check
        exif_data = image.getexif()

        if exif_data:
            result["forensic_signals"].append(
                "EXIF metadata present"
            )
        else:
            result["synthetic_indicators"].append(
                "No EXIF metadata found"
            )

    # --------------------------------------------------
    # OpenCV validation
    # --------------------------------------------------

    # Decode with Pillow, then convert to OpenCV BGR.
    # This supports HEIC/HEIF even when cv2.imread cannot.
    with Image.open(path) as pil_image:
        rgb_image = np.array(
            pil_image.convert("RGB")
        )

    image = cv2.cvtColor(
        rgb_image,
        cv2.COLOR_RGB2BGR
    )

    if image is None:
        result["warnings"].append(
            "OpenCV could not decode the image"
        )
        return result

    result["forensic_signals"].append(
        "Image successfully decoded by OpenCV"
    )

    # --------------------------------------------------
    # Pixel statistics
    # --------------------------------------------------

    pixels = image.astype(np.float32)

    mean_value = float(np.mean(pixels))
    std_value = float(np.std(pixels))

    result["pixel_statistics"] = {
        "mean": round(mean_value, 4),
        "standard_deviation": round(std_value, 4),
        "minimum": int(np.min(pixels)),
        "maximum": int(np.max(pixels)),
    }

    # --------------------------------------------------
    # Uniform-image check
    # --------------------------------------------------

    if std_value < 1.0:
        result["warnings"].append(
            "Image has extremely low pixel variation"
        )
    else:
        result["forensic_signals"].append(
            "Normal pixel variation detected"
        )

    # --------------------------------------------------
    # Alpha channel
    # --------------------------------------------------

    if result["channels"] == 4:
        result["forensic_signals"].append(
            "Image contains an alpha channel"
        )

    # --------------------------------------------------
    # Format-specific analysis
    # --------------------------------------------------

    if result["format"] == "JPEG":
        result["forensic_signals"].append(
            "JPEG image detected; compression analysis applicable"
        )

    elif result["format"] == "PNG":
        result["forensic_signals"].append(
            "PNG image detected; JPEG ELA is not directly applicable"
        )

    # ==================================================
    # SYNTHETIC IMAGE SCREENING
    # ==================================================

    synthetic_score = 0

    width = result["width"]
    height = result["height"]

    # --------------------------------------------------
    # 1. Missing EXIF metadata
    # --------------------------------------------------

    # Missing EXIF is common in legitimate exported images.
    # Record it as context without increasing the score.
    if not exif_data:
        pass

    # --------------------------------------------------
    # 2. Common generative-image dimensions
    #
    # This is only an indicator, not proof.
    # --------------------------------------------------

    common_ai_dimensions = {
        (1024, 1024),
        (1024, 1536),
        (1536, 1024),
        (1024, 1792),
        (1792, 1024),
    }

    if (width, height) in common_ai_dimensions:
        synthetic_score += 5

        result["synthetic_indicators"].append(
            "Image dimensions match a commonly used generative-image output size"
        )

    # --------------------------------------------------
    # 3. High-frequency noise analysis
    #
    # Synthetic images can sometimes exhibit different
    # local noise characteristics from camera images.
    # This is a screening heuristic only.
    # --------------------------------------------------

    gray = cv2.cvtColor(
        image,
        cv2.COLOR_BGR2GRAY
    )

    blurred = cv2.GaussianBlur(
        gray,
        (5, 5),
        0
    )

    residual = (
        gray.astype(np.float32)
        - blurred.astype(np.float32)
    )

    noise_std = float(np.std(residual))

    result["pixel_statistics"]["noise_standard_deviation"] = round(
        noise_std,
        4
    )

    if noise_std < 3.0:
        synthetic_score += 5

        result["synthetic_indicators"].append(
            "Low high-frequency noise level detected"
        )

    # --------------------------------------------------
    # 4. Image smoothness
    # --------------------------------------------------

    laplacian = cv2.Laplacian(
        gray,
        cv2.CV_64F
    )

    laplacian_variance = float(
        laplacian.var()
    )

    result["pixel_statistics"]["laplacian_variance"] = round(
        laplacian_variance,
        4
    )

    if laplacian_variance < 80:
        synthetic_score += 5

        result["synthetic_indicators"].append(
            "Relatively smooth image texture detected"
        )

    # --------------------------------------------------
    # Clamp score
    # --------------------------------------------------

    synthetic_score = max(
        0,
        min(100, synthetic_score)
    )

    # --------------------------------------------------
    # Synthetic classification
    # --------------------------------------------------

    if synthetic_score >= 5:
        synthetic_result = "WEAK_SYNTHETIC_INDICATORS"
    else:
        synthetic_result = "NO_SIGNIFICANT_SYNTHETIC_INDICATORS"

    # --------------------------------------------------
    # Screening confidence
    # --------------------------------------------------

    # No trained or calibrated detection model is available.
    synthetic_confidence = 0

    result["synthetic_screening"] = {
        "result": synthetic_result,
        "score": synthetic_score,
        "confidence": synthetic_confidence,
        "confidence_available": False,
        "method": "HEURISTIC_SCREENING",
        "indicators": result["synthetic_indicators"],
        "limitations": [
            "This is a heuristic synthetic-image screening.",
            "It does not prove that an image was generated by AI.",
            "Screenshots, exported images, and edited images may produce similar indicators.",
            "A dedicated trained detection model would be required for stronger AI-generation classification."
        ]
    }

    return result
