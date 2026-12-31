def assess_image(forensic_analysis):
    """
    Produce a preliminary forensic screening assessment.

    This is NOT proof that an image is authentic,
    manipulated, or AI-generated.
    """

    signals = forensic_analysis.get(
        "forensic_signals",
        []
    )

    warnings = forensic_analysis.get(
        "warnings",
        []
    )

    reasons = []

    risk_score = 0

    # --------------------------------------------------
    # Decode failure
    # --------------------------------------------------

    if any(
        "could not be decoded" in warning.lower()
        for warning in warnings
    ):
        risk_score += 50

        reasons.append(
            "Image decoding problem detected"
        )

    # --------------------------------------------------
    # Extremely low pixel variation
    # --------------------------------------------------

    if any(
        "extremely low pixel variation"
        in warning.lower()
        for warning in warnings
    ):
        risk_score += 20

        reasons.append(
            "Very low pixel variation detected"
        )

    # --------------------------------------------------
    # Normal pixel variation
    # --------------------------------------------------

    if any(
        "normal pixel variation"
        in signal.lower()
        for signal in signals
    ):
        reasons.append(
            "Normal pixel variation detected"
        )

    # --------------------------------------------------
    # Format-specific analysis
    # --------------------------------------------------

    image_format = (
        forensic_analysis.get("format")
        or ""
    ).upper()

    if image_format == "PNG":
        reasons.append(
            "PNG format detected; JPEG ELA is not applicable"
        )

    elif image_format == "JPEG":
        reasons.append(
            "JPEG format detected; compression analysis can be applied"
        )

    # --------------------------------------------------
    # Clamp integrity score
    # --------------------------------------------------

    risk_score = max(
        0,
        min(100, risk_score)
    )

    # --------------------------------------------------
    # Integrity classification
    # --------------------------------------------------

    if risk_score >= 60:
        result = "SUSPICIOUS"

    elif risk_score >= 30:
        result = "REVIEW_REQUIRED"

    else:
        result = "NO_OBVIOUS_MANIPULATION_DETECTED"

    # --------------------------------------------------
    # Integrity confidence
    # --------------------------------------------------

    # No calibrated confidence model is available.
    confidence = 0

    # --------------------------------------------------
    # Risk level
    # --------------------------------------------------

    if risk_score >= 60:
        risk_level = "HIGH"

    elif risk_score >= 30:
        risk_level = "MEDIUM"

    else:
        risk_level = "LOW"

    # --------------------------------------------------
    # Origin is assessed separately from structural risk.
    overall_result = result if risk_score >= 30 else "NO_OBVIOUS_ISSUES_DETECTED"

    return {
        "result": result,
        "confidence": confidence,
        "confidence_available": False,

        "overall_result": overall_result,

        "risk_score": risk_score,
        "risk_level": risk_level,
        "reasons": reasons,

        "synthetic_screening": {
            "result": "UNDETERMINED",
            "confidence_available": False
        },
        "limitations": [
            "This is a preliminary forensic screening.",
            "The result does not prove authenticity or manipulation.",
            "Generation metadata is editable and can be removed.",
            "Additional forensic examination may be required."
        ]
    }
