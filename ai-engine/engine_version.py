"""
Central version information for the forensic screening engine.
"""

ENGINE_NAME = "Forensic Screening Engine"

ENGINE_VERSION = "2.11.0"

ANALYSIS_SCHEMA_VERSION = 2

MODEL_USED = f"{ENGINE_NAME} v{ENGINE_VERSION}"

SUPPORTED_ANALYSIS_TRIGGERS = frozenset({
    "upload",
    "manual_reanalysis",
    "recovery",
    "maintenance"
})

SCREENING_METHOD = "heuristic_forensic_screening"

CALIBRATED_CONFIDENCE_AVAILABLE = False
