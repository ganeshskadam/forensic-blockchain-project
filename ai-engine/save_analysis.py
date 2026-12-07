from database import get_connection
import json


def save_analysis(
    evidence_id,
    assessment,
    forensic_details,
    model_used="Forensic Screening Engine v1"
):
    connection = None

    try:
        connection = get_connection()

        query = """
            INSERT INTO ai_analysis (
                evidence_id,
                ai_result,
                confidence_score,
                model_used,
                analysis_details
            )
            VALUES (%s, %s, %s, %s, %s::jsonb)
            RETURNING analysis_id, analyzed_at
        """

        synthetic_screening = assessment.get(
            "synthetic_screening",
            {}
        )

        analysis_details = json.dumps({
            "overall_result": assessment.get(
                "overall_result",
                assessment.get("result", "PENDING")
            ),
            "integrity_result": assessment.get(
                "result",
                "PENDING"
            ),
            "integrity_confidence": assessment.get(
                "confidence",
                0
            ),
            "confidence_available": assessment.get(
                "confidence_available",
                False
            ),
            "risk_score": assessment.get(
                "risk_score",
                0
            ),
            "risk_level": assessment.get(
                "risk_level",
                "LOW"
            ),
            "reasons": assessment.get(
                "reasons",
                []
            ),
            "synthetic_screening": synthetic_screening,
            "limitations": assessment.get(
                "limitations",
                []
            ),
            "forensic_analysis": forensic_details
        })

        confidence_score = synthetic_screening.get(
            "confidence",
            assessment.get("confidence", 0)
        )

        ai_result = assessment.get(
            "overall_result",
            assessment.get("result", "PENDING")
        )

        with connection.cursor() as cursor:
            cursor.execute(
                query,
                (
                    evidence_id,
                    ai_result,
                    confidence_score,
                    model_used,
                    analysis_details
                )
            )

            saved = cursor.fetchone()

        connection.commit()

        return {
            "analysis_id": saved[0],
            "analyzed_at": saved[1]
        }

    except Exception:
        if connection:
            connection.rollback()

        raise

    finally:
        if connection:
            connection.close()
