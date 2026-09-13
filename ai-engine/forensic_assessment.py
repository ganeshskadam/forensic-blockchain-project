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

    # --------------------------------------------------
    # Synthetic image screening
    # --------------------------------------------------

    synthetic_screening = (
        forensic_analysis.get(
            "synthetic_screening",
            {}
        )
    )

    synthetic_result = synthetic_screening.get(
        "result",
        "NOT_AVAILABLE"
    )

    synthetic_confidence = synthetic_screening.get(
        "confidence",
        0
    )

    synthetic_score = synthetic_screening.get(
        "score",
        0
    )

    # --------------------------------------------------
    # Overall forensic screening result
    # --------------------------------------------------

    if synthetic_result == "POSSIBLE_SYNTHETIC_INDICATORS":
        overall_result = "POSSIBLE_AI_GENERATED"

    elif result in [
        "SUSPICIOUS",
        "REVIEW_REQUIRED"
    ]:
        overall_result = result

    else:
        overall_result = "NO_OBVIOUS_ISSUES_DETECTED"

    return {
        "result": result,
        "confidence": confidence,

        "overall_result": overall_result,

        "risk_score": risk_score,
        "risk_level": risk_level,
        "reasons": reasons,

        "synthetic_screening": {
            "result": synthetic_result,
            "confidence": synthetic_confidence,
            "score": synthetic_score,
            "indicators": synthetic_screening.get(
                "indicators",
                []
            ),
            "limitations": synthetic_screening.get(
                "limitations",
                []
            )
        },

        "limitations": [
            "This is a preliminary forensic screening.",
            "The result does not prove authenticity or manipulation.",
            "Synthetic-image screening is heuristic-based.",
            "Additional forensic examination may be required."
        ]
    }
