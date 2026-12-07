"""
Secure preparation of registered evidence for forensic screening.
"""

import os
import shutil
import tempfile
from pathlib import Path
from contextlib import contextmanager

from database import get_connection

from evidence_integrity import (
    EvidenceIntegrityError,
    validate_sha256,
    verify_evidence
)


PROJECT_ROOT = Path(__file__).resolve().parent.parent

BACKEND_ROOT = PROJECT_ROOT / "backend"

EVIDENCE_ROOT = (
    BACKEND_ROOT / "uploads" / "evidence"
).resolve()


def resolve_registered_path(storage_path):

    if not storage_path:
        raise EvidenceIntegrityError(
            "Registered storage path is missing."
        )

    path = Path(storage_path)

    if not path.is_absolute():
        path = BACKEND_ROOT / path

    if path.is_symlink():
        raise EvidenceIntegrityError(
            "Symbolic link evidence is not permitted."
        )

    path = path.resolve(strict=True)

    if not path.is_relative_to(EVIDENCE_ROOT):
        raise EvidenceIntegrityError(
            "Evidence is outside the registered storage directory."
        )

    if not path.is_file():
        raise EvidenceIntegrityError(
            "Registered evidence is not a regular file."
        )

    return path


def validate_source(
    source,
    expected_hash,
    expected_size
):

    if source.stat().st_size != expected_size:
        raise EvidenceIntegrityError(
            "Registered evidence size mismatch."
        )

    verify_evidence(source, expected_hash)

    if source.stat().st_size != expected_size:
        raise EvidenceIntegrityError(
            "Evidence size changed during verification."
        )


@contextmanager
def prepare_evidence(
    evidence_id,
    supplied_path
):

    connection = get_connection()

    try:

        connection.autocommit = True

        with connection.cursor() as cursor:

            cursor.execute(
                """
                SELECT pg_try_advisory_lock(
                    hashtextextended(
                        %s::text,
                        20261207
                    )
                )
                """,
                (evidence_id,)
            )

            locked = cursor.fetchone()[0]

            if not locked:
                raise EvidenceIntegrityError(
                    "Analysis is already running for this evidence."
                )

            cursor.execute(
                """
                SELECT
                    evidence_id,
                    file_name,
                    file_size_bytes,
                    sha256_hash,
                    storage_path,
                    uploaded_by
                FROM evidence
                WHERE evidence_id = %s
                """,
                (evidence_id,)
            )

            row = cursor.fetchone()

        if not row:
            raise EvidenceIntegrityError(
                "Registered evidence not found."
            )

        registered = {
            "evidence_id": row[0],
            "file_name": row[1],
            "file_size_bytes": row[2],
            "sha256_hash": row[3],
            "storage_path": row[4],
            "uploaded_by": row[5]
        }

        expected_hash = validate_sha256(
            registered["sha256_hash"]
        )

        expected_size = registered["file_size_bytes"]

        if expected_size is None or expected_size < 0:
            raise EvidenceIntegrityError(
                "Registered file size is invalid."
            )

        source = resolve_registered_path(
            registered["storage_path"]
        )

        requested = Path(supplied_path)

        if not requested.is_absolute():
            requested = BACKEND_ROOT / requested

        if requested.resolve(strict=True) != source:
            raise EvidenceIntegrityError(
                "Supplied path does not match registered evidence."
            )

        validate_source(
            source,
            expected_hash,
            expected_size
        )

        with tempfile.TemporaryDirectory(
            prefix="forensic-analysis-"
        ) as directory:

            snapshot = (
                Path(directory) / source.name
            )

            with source.open("rb") as original:
                with snapshot.open("xb") as copied:
                    shutil.copyfileobj(
                        original,
                        copied,
                        length=1024 * 1024
                    )

            os.chmod(snapshot, 0o400)

            validate_source(
                snapshot,
                expected_hash,
                expected_size
            )

            validate_source(
                source,
                expected_hash,
                expected_size
            )

            yield {
                "registered": registered,
                "source_path": source,
                "snapshot_path": snapshot,
                "sha256": expected_hash,
                "size": expected_size
            }

    finally:

        connection.close()


def verify_prepared_evidence(prepared):

    registered_path = resolve_registered_path(
        prepared["registered"]["storage_path"]
    )

    if registered_path != prepared["source_path"]:
        raise EvidenceIntegrityError(
            "Registered source path changed."
        )

    validate_source(
        prepared["source_path"],
        prepared["sha256"],
        prepared["size"]
    )

    validate_source(
        prepared["snapshot_path"],
        prepared["sha256"],
        prepared["size"]
    )

    return True
