import json
import math
import subprocess
import numpy as np

from pathlib import Path


def analyze_audio(file_path):

    path = Path(file_path)

    result = {
        "type": "audio",
        "metadata": {},
        "forensic_indicators": [],
        "warnings": [],
        "limitations": [
            "This is preliminary audio forensic screening.",
            "Audio metadata can be modified or removed.",
            "Silence and clipping do not prove manipulation.",
            "Sampled audio analysis does not examine every sample.",
            "This engine does not detect voice cloning or AI-generated speech.",
            "Additional forensic examination may be required."
        ]
    }

    metadata = result["metadata"]
    indicators = result["forensic_indicators"]
    warnings = result["warnings"]

    risk_score = 0
    reasons = []

    def finish():

        score = min(100, max(0, risk_score))

        if score >= 60:
            level = "HIGH"
            status = "SUSPICIOUS"

        elif score >= 30:
            level = "MEDIUM"
            status = "REVIEW_REQUIRED"

        else:
            level = "LOW"
            status = "NO_OBVIOUS_ISSUES_DETECTED"

        result["assessment_data"] = {
            "result": status,
            "overall_result": status,
            "confidence": 0,
            "confidence_available": False,
            "risk_score": score,
            "risk_level": level,
            "reasons": reasons or [
                "No obvious issues in inspected audio structures"
            ],
            "limitations": result["limitations"]
        }

        return result

    def safe_number(value):

        try:
            number = float(value)

            if math.isfinite(number) and number >= 0:
                return number

        except (TypeError, ValueError):
            pass

        return None

    # ==========================================
    # 1. Extract audio metadata
    # ==========================================

    try:

        process = subprocess.run(
            [
                "ffprobe",
                "-v", "error", "-protocol_whitelist", "file",
                "-show_format",
                "-show_streams",
                "-of", "json",
                str(path.resolve())
            ],
            capture_output=True,
            text=True,
            timeout=30,
            check=True
        )

        probe = json.loads(process.stdout)

        streams = [
            stream
            for stream in probe.get("streams", [])
            if stream.get("codec_type") == "audio"
        ]

        if not streams:

            risk_score = 50

            warnings.append(
                "No audio stream detected"
            )

            reasons.append(
                "Expected audio stream was not found"
            )

            return finish()

        audio = streams[0]
        container = probe.get("format", {})

        duration = safe_number(
            container.get("duration")
        )

        if not duration:
            duration = safe_number(
                audio.get("duration")
            )

        metadata.update({
            "container_format": container.get("format_name"),
            "duration_seconds": duration,
            "codec": audio.get("codec_name"),
            "codec_description": audio.get("codec_long_name"),
            "sample_rate": safe_number(
                audio.get("sample_rate")
            ),
            "channels": audio.get("channels"),
            "channel_layout": audio.get("channel_layout"),
            "sample_format": audio.get("sample_fmt"),
            "bit_rate": safe_number(
                audio.get("bit_rate")
                or container.get("bit_rate")
            ),
            "audio_stream_count": len(streams),
            "file_size_bytes": path.stat().st_size
        })

        indicators.append(
            "Audio metadata successfully extracted"
        )

        indicators.append(
            "Audio stream detected"
        )

    except Exception as error:

        risk_score = 50

        warnings.append(
            f"Audio metadata inspection failed: "
            f"{type(error).__name__}"
        )

        reasons.append(
            "Audio structure could not be verified"
        )

        return finish()

    # ==========================================
    # 2. Adaptive audio sampling
    # ==========================================

    window_seconds = 2.0

    if not duration:

        positions = [0.0]

        risk_score += 30

        warnings.append(
            "Audio duration unavailable"
        )

        reasons.append(
            "Full sampling coverage could not be determined"
        )

    else:

        window_seconds = min(
            window_seconds,
            duration
        )

        if duration <= 10:
            target = 3

        elif duration <= 60:
            target = 5

        elif duration <= 300:
            target = 10

        else:
            target = 20

        target = min(
            target,
            max(
                1,
                int(duration / window_seconds)
            )
        )

        positions = np.linspace(
            0,
            max(0, duration - window_seconds),
            num=target
        ).tolist()

    metadata["sampling_method"] = (
        "ADAPTIVE_UNIFORM_AUDIO_SAMPLING"
    )

    metadata["target_sample_count"] = len(positions)

    metadata["sample_window_seconds"] = (
        window_seconds
    )

    metadata["analysis_sample_rate"] = 16000

    # ==========================================
    # 3. Decode sampled audio
    # ==========================================

    sampled_segments = []
    failed_segments = 0

    total_samples = 0
    silent_samples = 0
    near_full_scale_samples = 0

    total_squared_amplitude = 0.0
    peak_amplitude = 0.0

    waveform = []
    examined_intervals = []

    for position in positions:

        try:

            process = subprocess.run(
                [
                    "ffmpeg",
                    "-nostdin",
                    "-v", "error", "-protocol_whitelist", "file",
                    "-ss", str(position),
                    "-i", str(path.resolve()),
                    "-t", str(window_seconds),
                    "-map", "0:a:0",
                    "-vn",
                    "-sn",
                    "-dn",
                    "-ac", "1",
                    "-ar", "16000",
                    "-f", "f32le",
                    "pipe:1"
                ],
                capture_output=True,
                timeout=20,
                check=True
            )

            samples = np.frombuffer(
                process.stdout,
                dtype="<f4"
            )

            if (
                samples.size == 0
                or not np.all(np.isfinite(samples))
            ):
                raise ValueError(
                    "Invalid audio samples"
                )

            absolute = np.abs(samples)

            count = int(samples.size)

            silence_count = int(
                np.count_nonzero(
                    absolute < 0.001
                )
            )

            clipping_count = int(
                np.count_nonzero(
                    absolute >= 0.99
                )
            )

            squared = float(
                np.sum(
                    samples.astype(np.float64) ** 2
                )
            )

            rms = math.sqrt(squared / count)

            peak = float(np.max(absolute))

            decoded_duration = count / 16000

            total_samples += count
            silent_samples += silence_count

            near_full_scale_samples += (
                clipping_count
            )

            total_squared_amplitude += squared

            peak_amplitude = max(
                peak_amplitude,
                peak
            )

            examined_intervals.append(
                (
                    float(position),
                    float(position + decoded_duration)
                )
            )

            sampled_segments.append({
                "position_seconds": round(
                    position, 3
                ),
                "decoded_duration_seconds": round(
                    decoded_duration, 3
                ),
                "rms_dbfs": round(
                    20 * math.log10(
                        max(rms, 1e-10)
                    ),
                    2
                ),
                "peak_amplitude": round(
                    peak, 4
                ),
                "silence_percent": round(
                    silence_count / count * 100,
                    2
                ),
                "near_full_scale_percent": round(
                    clipping_count / count * 100,
                    2
                )
            })

            # Compact waveform preview.
            # Each sampled segment has up to 40 peaks.

            peaks = [
                round(
                    float(np.max(np.abs(chunk))),
                    4
                )
                for chunk in np.array_split(
                    samples,
                    min(40, count)
                )
                if chunk.size
            ]

            waveform.append({
                "position_seconds": round(
                    position, 3
                ),
                "peaks": peaks
            })

        except Exception as error:

            failed_segments += 1

            warnings.append(
                f"Audio segment at {position:.2f}s "
                f"could not be decoded: "
                f"{type(error).__name__}"
            )

    # ==========================================
    # 4. Calculate sampling statistics
    # ==========================================

    metadata["sampled_segments"] = len(
        sampled_segments
    )

    metadata["failed_segments"] = failed_segments

    metadata["segment_details"] = sampled_segments

    metadata["waveform_preview"] = waveform

    metadata["sampling_success_percent"] = round(
        len(sampled_segments) /
        len(positions) * 100,
        2
    )

    if total_samples == 0:

        risk_score += 50

        reasons.append(
            "No sampled audio could be decoded"
        )

        return finish()

    # Calculate unique sampled duration.
    # Overlapping intervals are not counted twice.

    merged = []

    for start, end in sorted(examined_intervals):

        if duration:
            end = min(end, duration)

        if end <= start:
            continue

        if merged and start <= merged[-1][1]:

            merged[-1][1] = max(
                merged[-1][1],
                end
            )

        else:
            merged.append([start, end])

    examined_seconds = sum(
        end - start
        for start, end in merged
    )

    metadata["examined_audio_seconds"] = round(
        examined_seconds, 3
    )

    metadata["sampling_coverage_percent"] = (
        round(
            min(
                100,
                examined_seconds / duration * 100
            ),
            2
        )
        if duration else None
    )

    silence_percent = (
        silent_samples / total_samples * 100
    )

    clipping_percent = (
        near_full_scale_samples /
        total_samples * 100
    )

    rms = math.sqrt(
        total_squared_amplitude /
        total_samples
    )

    metadata["silence_percent"] = round(
        silence_percent, 2
    )

    metadata["near_full_scale_percent"] = round(
        clipping_percent, 2
    )

    metadata["rms_dbfs"] = round(
        20 * math.log10(
            max(rms, 1e-10)
        ),
        2
    )

    metadata["peak_amplitude"] = round(
        peak_amplitude, 4
    )

    indicators.append(
        f"Successfully decoded "
        f"{len(sampled_segments)} audio segment(s)"
    )

    # ==========================================
    # 5. Preliminary risk assessment
    # ==========================================

    if failed_segments > 0:

        risk_score += 30

        reasons.append(
            "Some sampled audio segments could not be decoded"
        )

    if silence_percent >= 95:

        warnings.append(
            "Sampled audio is predominantly silent"
        )

    if clipping_percent >= 1:

        warnings.append(
            "Near-full-scale audio samples detected; "
            "possible clipping requires further examination"
        )

    indicators.append(
        "Sampled audio amplitude screening completed"
    )

    return finish()
