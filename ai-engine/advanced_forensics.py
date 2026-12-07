from metadata_forensics import extract_advanced_metadata
from metadata_assessment import assess_metadata


def integrate_advanced_forensics(result, file_path):

    metadata = extract_advanced_metadata(file_path)

    metadata_assessment = assess_metadata(metadata)

    result["advanced_metadata"] = metadata

    result["metadata_assessment"] = metadata_assessment

    analysis = result.get("analysis", {})

    assessment = analysis.get("assessment_data")

    if not assessment:
        assessment = analysis.get("assessment")

    if not assessment:
        return result

    existing_risk = assessment.get("risk_score", 0)

    metadata_risk = metadata_assessment.get(
        "risk_score", 0
    )

    # Avoid double-counting related findings.

    combined_risk = min(
        100,
        max(existing_risk, metadata_risk)
    )

    assessment["structural_risk_score"] = (
        existing_risk
    )

    assessment["metadata_risk_score"] = (
        metadata_risk
    )

    assessment["risk_score"] = combined_risk

    if combined_risk >= 60:

        assessment["risk_level"] = "HIGH"

        assessment["result"] = "SUSPICIOUS"

        assessment["overall_result"] = "SUSPICIOUS"

    elif combined_risk >= 30:

        assessment["risk_level"] = "MEDIUM"

        assessment["result"] = "REVIEW_REQUIRED"

        assessment["overall_result"] = "REVIEW_REQUIRED"

    else:

        assessment["risk_level"] = "LOW"

    reasons = assessment.setdefault(
        "reasons", []
    )

    if metadata_assessment.get(
        "file_type_consistency"
    ) == "MISMATCH":

        reasons.append(
            "File extension does not match detected file content"
        )

    if metadata.get("status") in (
        "FAILED",
        "PARTIAL",
        "NOT_AVAILABLE"
    ):

        reasons.append(
            "Advanced metadata inspection was incomplete"
        )

    assessment["confidence"] = 0

    assessment["confidence_available"] = False

    return result
