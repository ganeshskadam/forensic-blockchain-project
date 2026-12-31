"""
Append-only storage for versioned forensic screening reports.
"""

import json

from database import get_connection

from engine_version import (
    ENGINE_VERSION,
    ANALYSIS_SCHEMA_VERSION,
    MODEL_USED,
    SUPPORTED_ANALYSIS_TRIGGERS,
    SCREENING_METHOD
)

from evidence_integrity import (
    validate_sha256,
    EvidenceIntegrityError
)

from secure_evidence import verify_prepared_evidence


def build_analysis_details(
    assessment,
    forensic_details,
    analyzed_sha256
):

    validate_sha256(analyzed_sha256)

    risk_score = assessment.get("risk_score")

    if (
        isinstance(risk_score, bool)
        or not isinstance(risk_score, int)
        or not 0 <= risk_score <= 100
    ):
        raise ValueError("Invalid forensic risk score.")

    if risk_score >= 60:
        expected_level = "HIGH"
        expected_result = "SUSPICIOUS"

    elif risk_score >= 30:
        expected_level = "MEDIUM"
        expected_result = "REVIEW_REQUIRED"

    else:
        expected_level = "LOW"
        expected_result = "NO_OBVIOUS_ISSUES_DETECTED"

    if assessment.get("risk_level") != expected_level:
        raise ValueError("Inconsistent forensic risk level.")

    if assessment.get("overall_result") != expected_result:
        raise ValueError("Inconsistent overall result.")

    if not isinstance(forensic_details, dict):
        raise ValueError("Invalid forensic report details.")

    synthetic_screening = dict(
        assessment.get("synthetic_screening") or {}
    )

    synthetic_screening["confidence"] = 0
    synthetic_screening["confidence_available"] = False

    return {
        "engine_version": ENGINE_VERSION,
        "analysis_schema_version": ANALYSIS_SCHEMA_VERSION,
        "screening_method": SCREENING_METHOD,
        "analyzed_sha256": analyzed_sha256,
        "overall_result": expected_result,
        "integrity_result": assessment.get(
            "result", "PENDING"
        ),
        "integrity_confidence": 0,
        "confidence_available": False,
        "risk_score": risk_score,
        "risk_level": expected_level,
        "reasons": assessment.get("reasons", []),
        "synthetic_screening": synthetic_screening,
        "limitations": assessment.get("limitations", []),
        "forensic_analysis": forensic_details
    }


class ScreeningAccessError(PermissionError):
    pass


def check_requester(cursor, evidence_id, requested_by, trigger):
    cursor.execute("""
        SELECT u.user_id
        FROM users u JOIN evidence e ON e.evidence_id = %s
        WHERE u.user_id = %s AND (
            u.role = 'admin' OR (
                (u.role = 'investigator' OR
                 (u.role = 'forensic_analyst' AND %s = 'manual_reanalysis'))
                AND EXISTS (
                    SELECT 1 FROM case_assignments ca
                    WHERE ca.case_id = e.case_id AND ca.user_id = u.user_id
                    FOR SHARE OF ca
                )
            )
        )
        FOR SHARE OF u
    """, (evidence_id, requested_by, trigger))
    if not cursor.fetchone():
        raise ScreeningAccessError("No permission to save this screening.")


def save_versioned_analysis(
    prepared,
    assessment,
    forensic_details,
    analysis_trigger,
    requested_by=None, *, batch=False
):

    if analysis_trigger not in SUPPORTED_ANALYSIS_TRIGGERS:
        raise ValueError("Unsupported analysis trigger.")

    if requested_by is not None:

        if (
            type(requested_by) is not int
            or not 1 <= requested_by <= 2147483647
        ):
            raise ValueError("Invalid requesting user.")

    if (
        analysis_trigger == "manual_reanalysis"
        and requested_by is None
    ):
        raise ValueError(
            "Manual reanalysis requires a requesting user."
        )

    registered = prepared["registered"]

    evidence_id = registered["evidence_id"]

    analyzed_sha256 = validate_sha256(
        prepared["sha256"]
    )

    details = build_analysis_details(
        assessment,
        forensic_details,
        analyzed_sha256
    )

    connection = get_connection()

    try:

        with connection.cursor() as cursor:

            if batch:
                details["screening_mode"] = "admin_batch"
                if ENGINE_VERSION != "2.11.0" or analysis_trigger != "manual_reanalysis":
                    raise ValueError("Review batch target before upgrading.")
                cursor.execute("""SELECT user_id FROM users WHERE user_id=%s
                    AND role='admin' AND disabled_at IS NULL FOR SHARE""", (requested_by,))
                if not cursor.fetchone():
                    raise ScreeningAccessError("Active administrator required.")
            cursor.execute("""
                SELECT
                    sha256_hash,
                    storage_path,
                    file_size_bytes
                FROM evidence
                WHERE evidence_id = %s
            """ + (" FOR UPDATE" if batch else " FOR SHARE"), (evidence_id,))

            row = cursor.fetchone()

            if not row:
                raise EvidenceIntegrityError(
                    "Registered evidence no longer exists."
                )

            if (
                row[0] != analyzed_sha256
                or row[1] != registered["storage_path"]
                or row[2] != prepared["size"]
            ):
                raise EvidenceIntegrityError(
                    "Registered evidence information changed."
                )

            if requested_by is not None:

                check_requester(cursor, evidence_id, requested_by, analysis_trigger)

            verify_prepared_evidence(prepared)
            if batch:
                cursor.execute("""SELECT analysis_id, engine_version, analyzed_sha256
                    FROM ai_analysis WHERE evidence_id=%s ORDER BY analysis_id DESC LIMIT 1""",
                    (evidence_id,))
                previous = cursor.fetchone()
                if previous:
                    aid, version, digest = previous
                    if digest is not None and digest != analyzed_sha256:
                        raise EvidenceIntegrityError("Previous analysis hash differs.")
                    if version == ENGINE_VERSION and digest == analyzed_sha256:
                        connection.rollback()
                        return {"skipped": True, "analysis_id": aid, "engine_version": version}
                    if version is not None:
                        parts = version.split(".")
                        if (len(parts) != 3 or not all(p.isdecimal() for p in parts)
                                or tuple(map(int, parts)) >= tuple(map(int, ENGINE_VERSION.split(".")))):
                            raise ValueError("Protected analysis version.")

            cursor.execute("""
                INSERT INTO ai_analysis (
                    evidence_id,
                    ai_result,
                    confidence_score,
                    model_used,
                    analysis_details,
                    engine_version,
                    analysis_schema_version,
                    analyzed_sha256,
                    analysis_trigger,
                    requested_by,
                    analyzed_at,
                    recorded_at
                )
                VALUES (
                    %s, %s, %s, %s, %s::jsonb,
                    %s, %s, %s, %s, %s,
                    statement_timestamp()
                        AT TIME ZONE 'Asia/Kolkata',
                    statement_timestamp()
                )
                RETURNING
                    analysis_id,
                    analyzed_at,
                    recorded_at
            """, (
                evidence_id,
                details["overall_result"],
                0,
                MODEL_USED,
                json.dumps(details, allow_nan=False),
                ENGINE_VERSION,
                ANALYSIS_SCHEMA_VERSION,
                analyzed_sha256,
                analysis_trigger,
                requested_by
            ))

            saved = cursor.fetchone()

        connection.commit()

        return {
            "analysis_id": saved[0],
            "analyzed_at": saved[1],
            "recorded_at": saved[2],
            "engine_version": ENGINE_VERSION,
            "analysis_schema_version": ANALYSIS_SCHEMA_VERSION,
            "analyzed_sha256": analyzed_sha256,
            "analysis_trigger": analysis_trigger,
            "requested_by": requested_by
        }

    except Exception:

        connection.rollback()
        raise

    finally:

        connection.close()
