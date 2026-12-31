"""
Secure versioned forensic analysis pipeline.
"""

from forensic_analyzer import analyze_file

from secure_evidence import (
    prepare_evidence,
    verify_prepared_evidence
)

from snapshot_metadata import (
    capture_registered_filesystem_metadata,
    separate_snapshot_metadata
)

from save_versioned_analysis import (
    build_analysis_details,
    save_versioned_analysis
)

from evidence_integrity import EvidenceIntegrityError

from engine_version import (
    SUPPORTED_ANALYSIS_TRIGGERS
)


def normalize_assessment(assessment):

    assessment = dict(assessment)

    risk = assessment.get("risk_score")

    if type(risk) is not int or not 0 <= risk <= 100:
        raise ValueError(
            "Invalid forensic risk score."
        )

    if risk >= 60:

        level = "HIGH"
        result = "SUSPICIOUS"

    elif risk >= 30:

        level = "MEDIUM"
        result = "REVIEW_REQUIRED"

    else:

        level = "LOW"
        result = "NO_OBVIOUS_ISSUES_DETECTED"

    assessment["risk_level"] = level
    assessment["overall_result"] = result
    assessment["confidence"] = 0
    assessment["confidence_available"] = False

    return assessment


def extract_report(result):

    analysis = result.get("analysis", {})

    assessment = (
        analysis.get("assessment_data")
        or analysis.get("assessment")
    )

    if not assessment:

        raise ValueError(
            "No supported forensic assessment generated."
        )

    assessment = normalize_assessment(
        assessment
    )

    if analysis.get("type") in (
        "video",
        "audio",
        "office",
        "pdf",
        "text"
    ):

        forensic_details = {
            "type": analysis.get("type"),
            "metadata": analysis.get(
                "metadata", {}
            ),
            "forensic_indicators": analysis.get(
                "forensic_indicators", []
            ),
            "warnings": analysis.get(
                "warnings", []
            ),
            "limitations": analysis.get(
                "limitations", []
            ),
            "confidence_available": False
        }

    else:

        forensic_details = dict(
            analysis.get(
                "forensic_analysis", {}
            )
        )

        forensic_details["type"] = analysis.get(
            "type"
        )

    forensic_details["advanced_metadata"] = (
        result.get("advanced_metadata", {})
    )

    forensic_details["metadata_assessment"] = (
        result.get("metadata_assessment", {})
    )

    forensic_details["structural_risk_score"] = (
        assessment.get("structural_risk_score")
    )

    forensic_details["metadata_risk_score"] = (
        assessment.get("metadata_risk_score")
    )

    forensic_details["confidence_available"] = False

    return assessment, forensic_details


def run_versioned_analysis(
    evidence_id,
    file_path,
    analysis_trigger="maintenance",
    requested_by=None,
    *,
    dry_run=True, chain_hash=None, batch=False
):

    if analysis_trigger not in SUPPORTED_ANALYSIS_TRIGGERS:

        raise ValueError(
            "Unsupported analysis trigger."
        )

    if requested_by is not None:

        if (
            type(requested_by) is not int
            or not 1 <= requested_by <= 2147483647
        ):
            raise ValueError(
                "Invalid requesting user."
            )

    if (
        analysis_trigger == "manual_reanalysis"
        and requested_by is None
    ):

        raise ValueError(
            "Manual reanalysis requires a requesting user."
        )

    with prepare_evidence(
        evidence_id,
        file_path
    ) as prepared:

        if not dry_run and chain_hash != prepared["sha256"]:
            raise EvidenceIntegrityError("On-chain hash mismatch.")

        source_metadata = (
            capture_registered_filesystem_metadata(
                prepared["source_path"]
            )
        )

        result = analyze_file(
            prepared["snapshot_path"]
        )

        if "error" in result:

            raise RuntimeError(
                str(result["error"])
            )

        if result.get("sha256") != prepared["sha256"]:

            raise EvidenceIntegrityError(
                "Analyzer input SHA-256 mismatch."
            )

        if result.get("file_size") != prepared["size"]:

            raise EvidenceIntegrityError(
                "Analyzer input size mismatch."
            )

        result = separate_snapshot_metadata(
            result,
            prepared,
            source_metadata
        )

        assessment, forensic_details = (
            extract_report(result)
        )

        # Apply only to the verified temporary copy. Preserve the established
        # structural/metadata risk calculation and legacy audit contract.
        from fc_rules import screen
        rules = screen(prepared["snapshot_path"], result["analysis"], forensic_details)
        if rules is not None:
            forensic_details["expert_rules"] = rules
            assessment["synthetic_screening"] = {
                "result": rules["origin"],
                "method": "DECLARED_METADATA_ONLY",
                "confidence_available": False,
                "indicators": [item["description"] for item in rules["findings"]
                               if item["code"].startswith(("TOOL_", "GENERATION_", "SOURCE_DECLARATION"))],
                "limitations": ["Metadata can be missing, copied or fabricated. Origin remains unverified."]
            }

        verify_prepared_evidence(prepared)

        details = build_analysis_details(
            assessment,
            forensic_details,
            prepared["sha256"]
        )

        response = {
            "success": True,
            "dry_run": dry_run,
            "evidence_id": evidence_id,
            "analysis_trigger": analysis_trigger,
            "requested_by": requested_by,
            "analyzed_sha256": prepared["sha256"],
            "analysis_details": details
        }

        if not dry_run:

            response["saved"] = save_versioned_analysis(
                prepared, assessment, forensic_details,
                analysis_trigger, requested_by, **({"batch": True} if batch else {})
            )

        return response
