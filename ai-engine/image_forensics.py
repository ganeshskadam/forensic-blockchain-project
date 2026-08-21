from pathlib import Path

import cv2
import numpy as np
from PIL import Image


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
    }

    # --------------------------------------------------
    # PIL validation
    # --------------------------------------------------

    with Image.open(path) as image:
        result["format"] = image.format
        result["width"] = image.width
        result["height"] = image.height
        result["channels"] = len(image.getbands())

    # --------------------------------------------------
    # OpenCV validation
    # --------------------------------------------------

    image = cv2.imread(
        str(path),
        cv2.IMREAD_UNCHANGED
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

    result["pixel_statistics"] = {
        "mean": round(
            float(np.mean(pixels)),
            4
        ),
        "standard_deviation": round(
            float(np.std(pixels)),
            4
        ),
        "minimum": int(
            np.min(pixels)
        ),
        "maximum": int(
            np.max(pixels)
        ),
    }

    # --------------------------------------------------
    # Uniform-image check
    # --------------------------------------------------

    if np.std(pixels) < 1.0:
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

    if len(image.shape) == 3 and image.shape[2] == 4:
        result["forensic_signals"].append(
            "Image contains an alpha channel"
        )

    # --------------------------------------------------
    # JPEG-specific warning
    # --------------------------------------------------

    if result["format"] == "JPEG":
        result["forensic_signals"].append(
            "JPEG image detected; compression analysis applicable"
        )

    elif result["format"] == "PNG":
        result["forensic_signals"].append(
            "PNG image detected; JPEG ELA is not directly applicable"
        )

    return result
