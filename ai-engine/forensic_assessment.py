def assess_image(forensic_analysis):
    """
    Produce a preliminary forensic screening assessment.

    This is NOT proof that an image is authentic or manipulated.
    It combines available forensic signals into a risk assessment.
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
    # Clamp score
    # --------------------------------------------------

    risk_score = max(
        0,
        min(100, risk_score)
    )

    # --------------------------------------------------
    # Preliminary classification
    # --------------------------------------------------

    if risk_score >= 60:
        result = "SUSPICIOUS"

    elif risk_score >= 30:
        result = "REVIEW_REQUIRED"

    else:
        result = "NO_OBVIOUS_MANIPULATION_DETECTED"

    # --------------------------------------------------
    # Confidence
    # --------------------------------------------------

    if result == "NO_OBVIOUS_MANIPULATION_DETECTED":
        confidence = 100 - risk_score

    elif result == "REVIEW_REQUIRED":
        confidence = 50 + risk_score / 2

    else:
        confidence = risk_score

    confidence = round(
        max(0, min(100, confidence)),
        2
    )

    # --------------------------------------------------
    # Risk level
    # --------------------------------------------------

    if risk_score >= 60:
        risk_level = "HIGH"

    elif risk_score >= 30:
        risk_level = "MEDIUM"

    else:
        risk_level = "LOW"

    return {
        "result": result,
        "confidence": confidence,
        "risk_score": risk_score,
        "risk_level": risk_level,
        "reasons": reasons,
        "limitations": [
            "This is a preliminary forensic screening.",
            "The result does not prove authenticity or manipulation.",
            "Additional forensic examination may be required."
        ]
    }
