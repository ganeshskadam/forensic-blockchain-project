from database import get_connection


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

        import json

        analysis_details = json.dumps({
            "risk_score": assessment.get(
                "risk_score"
            ),
            "risk_level": assessment.get(
                "risk_level"
            ),
            "reasons": assessment.get(
                "reasons",
                []
            ),
            "limitations": assessment.get(
                "limitations",
                []
            ),
            "forensic_analysis": forensic_details
        })

        with connection.cursor() as cursor:
            cursor.execute(
                query,
                (
                    evidence_id,
                    assessment.get(
                        "result",
                        "PENDING"
                    ),
                    assessment.get(
                        "confidence",
                        0
                    ),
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
