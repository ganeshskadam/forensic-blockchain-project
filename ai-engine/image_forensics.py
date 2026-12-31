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
            result["forensic_signals"].append(
                "No EXIF metadata found. This does not establish origin."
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

    del rgb_image
    pixels = image

    mean_value = float(np.mean(pixels, dtype=np.float64))
    means, deviations = cv2.meanStdDev(pixels)
    std_value = float(np.sqrt(np.mean(deviations**2 + (means-mean_value)**2)))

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
    # Texture is descriptive. Never use dimensions or missing EXIF as origin evidence.
    del pixels
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    del image
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    residual = gray.astype(np.float32) - blurred.astype(np.float32)
    result["pixel_statistics"]["noise_standard_deviation"] = round(float(residual.std()), 4)
    del residual, blurred
    result["pixel_statistics"]["laplacian_variance"] = round(
        float(cv2.Laplacian(gray, cv2.CV_32F).var()), 4
    )
    return result
