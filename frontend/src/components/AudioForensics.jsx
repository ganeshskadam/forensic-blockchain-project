import ReportSection from "./ReportSection";

function Metric({ label, value }) {
  return (
    <div className="audio-metric">
      <span>{label}</span>
      <strong>{value ?? "Not available"}</strong>
    </div>
  );
}

function formatNumber(value, unit = "", digits = 2) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(Number(value))
  ) {
    return "Not available";
  }

  return `${Number(value).toLocaleString("en-IN", {
    maximumFractionDigits: digits,
  })}${unit}`;
}

function AudioWaveform({ metadata }) {
  const segments = metadata.waveform_preview || [];
  const duration = Number(metadata.duration_seconds);

  if (!segments.length || !Number.isFinite(duration) || duration <= 0) {
    return (
      <div className="audio-unavailable">
        Waveform preview not available.
      </div>
    );
  }

  const width = 800;
  const height = 150;
  const center = height / 2;

  return (
    <div className="audio-waveform-panel">
      <div className="audio-waveform-heading">
        SAMPLED AUDIO WAVEFORM
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Peak amplitude preview of sampled audio segments"
        className="audio-waveform-svg"
      >
        {[0.25, 0.5, 0.75].map((position) => (
          <line
            key={position}
            x1="0"
            x2={width}
            y1={height * position}
            y2={height * position}
            stroke="#243b43"
            strokeWidth="1"
          />
        ))}

        {segments.map((segment, index) => {
          const peaks = segment.peaks || [];

          const details = (
            metadata.segment_details || []
          ).find(
            (item) =>
              item.position_seconds ===
              segment.position_seconds
          );

          const start = Number(segment.position_seconds);

          const length = Math.min(
            Number(
              details?.decoded_duration_seconds ??
              metadata.sample_window_seconds ??
              0
            ),
            Math.max(0, duration - start)
          );

          if (
            !peaks.length ||
            !Number.isFinite(start) ||
            !Number.isFinite(length) ||
            length <= 0
          ) {
            return null;
          }

          const x = start / duration * width;
          const segmentWidth = length / duration * width;

          return (
            <g key={index}>
              <rect
                x={x}
                y="0"
                width={segmentWidth}
                height={height}
                fill="#38bdf8"
                opacity="0.06"
              />

              {peaks.map((peak, peakIndex) => {
                const amplitude = Math.min(
                  1,
                  Math.max(0, Number(peak) || 0)
                );

                const barHeight = amplitude * center * 0.92;

                const barX =
                  x +
                  ((peakIndex + 0.5) / peaks.length) *
                    segmentWidth;

                return (
                  <line
                    key={peakIndex}
                    x1={barX}
                    x2={barX}
                    y1={center - barHeight}
                    y2={center + barHeight}
                    stroke="#38bdf8"
                    strokeWidth={Math.min(
                      2,
                      segmentWidth / peaks.length
                    )}
                    strokeLinecap="round"
                  />
                );
              })}
            </g>
          );
        })}
      </svg>

      <div className="audio-waveform-axis">
        <span>0 sec</span>
        <span>{formatNumber(duration / 2, " sec")}</span>
        <span>{formatNumber(duration, " sec")}</span>
      </div>

      <div className="audio-waveform-legend">
        <span className="audio-legend-dot" />
        Sampled regions
      </div>

      <p className="audio-note">
        Unsampled regions are left blank. This is a peak
        amplitude preview of sampled audio, not a continuous
        waveform of the entire recording.
      </p>
    </div>
  );
}

export default function AudioForensics({ forensic, command }) {
  if (forensic?.type !== "audio") {
    return null;
  }

  const metadata = forensic.metadata || {};

  const coverage = metadata.sampling_coverage_percent;

  const coverageAvailable =
    coverage !== null &&
    coverage !== undefined &&
    Number.isFinite(Number(coverage));

  const segments = metadata.segment_details || [];

  return (
    <>
      <ReportSection
        title="Audio Technical Information"
        command={command}
      >
        <div className="audio-metrics-grid">
          <Metric
            label="AUDIO CODEC"
            value={metadata.codec?.toUpperCase()}
          />

          <Metric
            label="DURATION"
            value={formatNumber(
              metadata.duration_seconds,
              " sec"
            )}
          />

          <Metric
            label="SAMPLE RATE"
            value={formatNumber(
              metadata.sample_rate,
              " Hz",
              0
            )}
          />

          <Metric
            label="CHANNELS"
            value={
              metadata.channels === 1
                ? "Mono (1)"
                : metadata.channels === 2
                  ? "Stereo (2)"
                  : metadata.channels
            }
          />

          <Metric
            label="BIT RATE"
            value={
              metadata.bit_rate != null
                ? formatNumber(
                    metadata.bit_rate / 1000,
                    " kbps"
                  )
                : "Not available"
            }
          />

          <Metric
            label="CONTAINER FORMAT"
            value={metadata.container_format}
          />

          <Metric
            label="SAMPLE FORMAT"
            value={metadata.sample_format}
          />

          <Metric
            label="AUDIO STREAMS"
            value={metadata.audio_stream_count}
          />

          <Metric
            label="CHANNEL LAYOUT"
            value={metadata.channel_layout}
          />
        </div>
      </ReportSection>

      <ReportSection
        title="Audio Waveform Analysis"
        command={command}
      >
        <AudioWaveform metadata={metadata} />
      </ReportSection>

      <ReportSection
        title="Audio Sampling Analysis"
        command={command}
      >
        <div className="audio-metrics-grid">
          <Metric
            label="SAMPLING METHOD"
            value={
              metadata.sampling_method
                ? "Adaptive uniform sampling"
                : "Not available"
            }
          />

          <Metric
            label="TARGET SEGMENTS"
            value={metadata.target_sample_count}
          />

          <Metric
            label="DECODED SEGMENTS"
            value={metadata.sampled_segments}
          />

          <Metric
            label="FAILED SEGMENTS"
            value={metadata.failed_segments}
          />

          <Metric
            label="SAMPLE WINDOW"
            value={formatNumber(
              metadata.sample_window_seconds,
              " sec"
            )}
          />

          <Metric
            label="EXAMINED AUDIO"
            value={formatNumber(
              metadata.examined_audio_seconds,
              " sec"
            )}
          />

          <Metric
            label="SAMPLING SUCCESS"
            value={formatNumber(
              metadata.sampling_success_percent,
              "%"
            )}
          />

          <Metric
            label="ANALYSIS SAMPLE RATE"
            value={formatNumber(
              metadata.analysis_sample_rate,
              " Hz",
              0
            )}
          />
        </div>

        <div className="audio-coverage">
          <div className="audio-coverage-heading">
            <span>AUDIO SAMPLING COVERAGE</span>

            <strong>
              {formatNumber(coverage, "%")}
            </strong>
          </div>

          {coverageAvailable && (
            <div
              className="audio-progress-track"
              role="progressbar"
              aria-label="Audio sampling coverage"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(
                100,
                Math.max(0, Number(coverage))
              )}
            >
              <div
                className="audio-progress-fill"
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(0, Number(coverage))
                  )}%`,
                }}
              />
            </div>
          )}

          <p className="audio-note">
            Sampling coverage indicates the estimated portion
            of recording duration examined. It is not an
            authenticity confidence score.
          </p>
        </div>
      </ReportSection>

      <ReportSection
        title="Signal and Amplitude Analysis"
        command={command}
      >
        <div className="audio-metrics-grid">
          <Metric
            label="SILENCE PERCENTAGE"
            value={formatNumber(
              metadata.silence_percent,
              "%"
            )}
          />

          <Metric
            label="NEAR-FULL-SCALE SAMPLES"
            value={formatNumber(
              metadata.near_full_scale_percent,
              "%"
            )}
          />

          <Metric
            label="RMS LEVEL"
            value={formatNumber(
              metadata.rms_dbfs,
              " dBFS"
            )}
          />

          <Metric
            label="PEAK AMPLITUDE"
            value={formatNumber(
              metadata.peak_amplitude,
              "",
              4
            )}
          />
        </div>

        <p className="audio-note">
          Signal statistics are calculated from sampled audio
          converted to mono at 16 kHz. Silence and
          near-full-scale samples do not establish manipulation
          or clipping in the original recording.
        </p>
      </ReportSection>

      {segments.length > 0 && (
        <ReportSection
          title="Detailed Audio Segment Analysis"
          command={command}
        >
          <div className="audio-table-wrapper">
            <table className="audio-segment-table">
              <thead>
                <tr>
                  <th>Segment</th>
                  <th>Position</th>
                  <th>Duration</th>
                  <th>RMS</th>
                  <th>Silence</th>
                  <th>Peak</th>
                </tr>
              </thead>

              <tbody>
                {segments.map((segment, index) => (
                  <tr key={index}>
                    <td>{index + 1}</td>

                    <td>
                      {formatNumber(
                        segment.position_seconds,
                        " sec"
                      )}
                    </td>

                    <td>
                      {formatNumber(
                        segment.decoded_duration_seconds,
                        " sec"
                      )}
                    </td>

                    <td>
                      {formatNumber(
                        segment.rms_dbfs,
                        " dBFS"
                      )}
                    </td>

                    <td>
                      {formatNumber(
                        segment.silence_percent,
                        "%"
                      )}
                    </td>

                    <td>
                      {formatNumber(
                        segment.peak_amplitude,
                        "",
                        4
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ReportSection>
      )}
    </>
  );
}
