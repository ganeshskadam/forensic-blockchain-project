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

    assessment = result.get(
        "analysis",
        {}
    ).get(
        "assessment"
    )

    forensic_details = result.get(
        "analysis",
        {}
    ).get(
        "forensic_analysis",
        {}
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
