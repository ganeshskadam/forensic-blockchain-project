import sys
import json

from forensic_analyzer import analyze_file
from save_analysis import save_analysis


def main():
    if len(sys.argv) != 3:
        print(
            "Usage: python analyze_and_save.py "
            "<evidence_id> <file_path>"
        )
        sys.exit(1)

    evidence_id = sys.argv[1]
    file_path = sys.argv[2]

    print("Starting forensic analysis...")

    result = analyze_file(file_path)

    if "error" in result:
        print(
            json.dumps(
                result,
                indent=2
            )
        )
        sys.exit(1)

    analysis_result = result.get("analysis", {})

    # Video analyzer returns assessment_data.
    # Image analyzer returns assessment.
    assessment = (
        analysis_result.get("assessment_data")
        or analysis_result.get("assessment")
    )

    # Preserve complete forensic analysis.
    if analysis_result.get("type") in (
        "video",
        "audio",
        "office",
        "pdf",
        "text"
    ):
        forensic_details = {
            "type": analysis_result.get("type"),
            "metadata": analysis_result.get("metadata", {}),
            "forensic_indicators": analysis_result.get(
                "forensic_indicators", []
            ),
            "warnings": analysis_result.get("warnings", []),
            "limitations": analysis_result.get("limitations", []),
            "confidence_available": assessment.get(
                "confidence_available", False
            ) if assessment else False
        }
    else:
        forensic_details = analysis_result.get(
            "forensic_analysis",
            {}
        )

    forensic_details["advanced_metadata"] = result.get(
        "advanced_metadata", {}
    )

    forensic_details["metadata_assessment"] = result.get(
        "metadata_assessment", {}
    )

    forensic_details["structural_risk_score"] = (
        assessment.get("structural_risk_score")
        if assessment else None
    )

    forensic_details["metadata_risk_score"] = (
        assessment.get("metadata_risk_score")
        if assessment else None
    )

    if not assessment:
        print(
            "ERROR: No forensic assessment generated."
        )
        sys.exit(1)

    print()
    print("Forensic assessment:")
    print(
        json.dumps(
            assessment,
            indent=2
        )
    )

    print()
    print("Saving analysis to PostgreSQL...")

    saved = save_analysis(
        evidence_id=evidence_id,
        assessment=assessment,
        forensic_details=forensic_details
    )

    print()
    print("AI analysis saved successfully.")
    print(
        json.dumps(
            saved,
            indent=2,
            default=str
        )
    )


if __name__ == "__main__":
    main()
