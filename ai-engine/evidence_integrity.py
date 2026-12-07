"""
Read-only evidence integrity verification.
"""

import hashlib
import hmac
import os
import re
import stat
from pathlib import Path


class EvidenceIntegrityError(Exception):
    pass


def validate_sha256(value):

    if not isinstance(value, str):
        raise EvidenceIntegrityError(
            "Registered SHA-256 is missing."
        )

    if not re.fullmatch(r"[a-f0-9]{64}", value):
        raise EvidenceIntegrityError(
            "Registered SHA-256 is invalid."
        )

    return value


def calculate_sha256(file_path):

    path = Path(file_path)

    digest = hashlib.sha256()

    with path.open("rb") as file:

        before = os.fstat(file.fileno())

        if not stat.S_ISREG(before.st_mode):
            raise EvidenceIntegrityError(
                "Evidence is not a regular file."
            )

        while True:

            chunk = file.read(1024 * 1024)

            if not chunk:
                break

            digest.update(chunk)

        after = os.fstat(file.fileno())

        if (
            before.st_size != after.st_size
            or before.st_mtime_ns != after.st_mtime_ns
            or before.st_ctime_ns != after.st_ctime_ns
        ):
            raise EvidenceIntegrityError(
                "Evidence changed during hashing."
            )

    current = path.stat()

    if (
        current.st_dev != after.st_dev
        or current.st_ino != after.st_ino
        or current.st_size != after.st_size
        or current.st_mtime_ns != after.st_mtime_ns
        or current.st_ctime_ns != after.st_ctime_ns
    ):
        raise EvidenceIntegrityError(
            "Evidence path changed during verification."
        )

    return digest.hexdigest()


def verify_evidence(file_path, expected_sha256):

    expected = validate_sha256(expected_sha256)

    actual = calculate_sha256(file_path)

    if not hmac.compare_digest(actual, expected):
        raise EvidenceIntegrityError(
            "Evidence SHA-256 mismatch."
        )

    return {
        "verified": True,
        "sha256": actual
    }
