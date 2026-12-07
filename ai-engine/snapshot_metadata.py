"""
Distinguish registered evidence metadata from temporary
analysis snapshot metadata.
"""

from datetime import datetime, timezone


def format_timestamp(value):

    return datetime.fromtimestamp(
        value,
        tz=timezone.utc
    ).isoformat()


def capture_registered_filesystem_metadata(source):

    info = source.stat()

    return {
        "metadata_source": "REGISTERED_STORAGE_FILE",
        "trust": "OBSERVED_FILESYSTEM_METADATA",
        "size_bytes": info.st_size,
        "modified_at": format_timestamp(info.st_mtime),
        "inode_changed_at": format_timestamp(info.st_ctime),
        "observed_at": datetime.now(
            timezone.utc
        ).isoformat(),
        "limitations": [
            "Filesystem timestamps describe the registered storage copy.",
            "They do not prove the original evidence creation time.",
            "Inode change time is not file creation time.",
            "Uploading or copying may alter filesystem timestamps."
        ]
    }


def separate_snapshot_metadata(
    result,
    prepared,
    source_metadata
):

    metadata = result.get("advanced_metadata")

    if not isinstance(metadata, dict):
        raise ValueError(
            "Advanced metadata report is unavailable."
        )

    snapshot_metadata = metadata.get(
        "filesystem_metadata", {}
    )

    metadata["snapshot_filesystem_metadata"] = (
        snapshot_metadata
    )

    metadata["filesystem_metadata"] = {}

    metadata["registered_filesystem_metadata"] = (
        source_metadata
    )

    metadata["analysis_input"] = {
        "source": "VERIFIED_TEMPORARY_SNAPSHOT",
        "registered_file_name": prepared[
            "registered"
        ]["file_name"],
        "analyzed_sha256": prepared["sha256"],
        "size_bytes": prepared["size"],
        "snapshot_verified": True
    }

    metadata.setdefault(
        "limitations", []
    ).extend([
        "Content analysis was performed on a verified temporary snapshot.",
        "Snapshot filesystem timestamps are not original evidence timestamps.",
        "Embedded metadata remains unverified."
    ])

    result["file_name"] = prepared[
        "registered"
    ]["file_name"]

    return result
