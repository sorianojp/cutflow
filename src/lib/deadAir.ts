export interface ActiveSegment {
  /** Offset in seconds from the start of the clip's current visible range */
  startOffset: number;
  /** End offset in seconds from the start of the clip's current visible range */
  endOffset: number;
}

/**
 * Detects non-silent ("keep") segments within a clip using its decoded
 * normalized waveform peaks (0..1). Silent runs below `threshold` lasting
 * at least `minSilenceSec` are cut out while keeping `paddingSec` of breath.
 */
export function detectActiveSpeechSegments(params: {
  peaks: number[];
  sourceStart: number;
  sourceDuration: number;
  clipDuration: number;
  speed: number;
  threshold?: number; // 0..1, default 0.12
  minSilenceSec?: number; // default 0.45s
  paddingSec?: number; // default 0.10s
}): ActiveSegment[] {
  const {
    peaks,
    sourceStart,
    sourceDuration,
    clipDuration,
    speed,
    threshold = 0.12,
    minSilenceSec = 0.45,
    paddingSec = 0.1,
  } = params;

  if (peaks.length === 0 || clipDuration <= 0.4 || sourceDuration <= 0) {
    return [{ startOffset: 0, endOffset: clipDuration }];
  }

  const startRatio = Math.max(0, Math.min(1, sourceStart / sourceDuration));
  const endRatio = Math.max(
    startRatio + 0.001,
    Math.min(1, (sourceStart + clipDuration * speed) / sourceDuration)
  );

  const startIdx = Math.floor(startRatio * peaks.length);
  const endIdx = Math.min(peaks.length, Math.max(startIdx + 1, Math.ceil(endRatio * peaks.length)));
  const slice = peaks.slice(startIdx, endIdx);
  if (slice.length < 4) {
    return [{ startOffset: 0, endOffset: clipDuration }];
  }

  const secPerBucket = clipDuration / slice.length;
  const minSilentBuckets = Math.max(1, Math.ceil(minSilenceSec / secPerBucket));

  // Find silent ranges
  const silences: Array<{ start: number; end: number }> = [];
  let silentRunStart = -1;

  for (let i = 0; i < slice.length; i++) {
    const isSilent = slice[i] < threshold;
    if (isSilent && silentRunStart === -1) {
      silentRunStart = i;
    } else if (!isSilent && silentRunStart !== -1) {
      if (i - silentRunStart >= minSilentBuckets) {
        silences.push({
          start: silentRunStart * secPerBucket,
          end: i * secPerBucket,
        });
      }
      silentRunStart = -1;
    }
  }
  if (silentRunStart !== -1 && slice.length - silentRunStart >= minSilentBuckets) {
    silences.push({
      start: silentRunStart * secPerBucket,
      end: clipDuration,
    });
  }

  if (silences.length === 0) {
    return [{ startOffset: 0, endOffset: clipDuration }];
  }

  // Invert silences into kept active segments with breath padding
  const kept: ActiveSegment[] = [];
  let cursor = 0;

  for (const s of silences) {
    const cutStart = Math.min(clipDuration, s.start + paddingSec);
    const cutEnd = Math.max(0, s.end - paddingSec);
    if (cutEnd <= cutStart) continue;

    if (cutStart - cursor >= 0.2) {
      kept.push({
        startOffset: Number(cursor.toFixed(3)),
        endOffset: Number(cutStart.toFixed(3)),
      });
    }
    cursor = Math.max(cursor, cutEnd);
  }

  if (clipDuration - cursor >= 0.2) {
    kept.push({
      startOffset: Number(cursor.toFixed(3)),
      endOffset: Number(clipDuration.toFixed(3)),
    });
  }

  return kept.length > 0 ? kept : [{ startOffset: 0, endOffset: clipDuration }];
}
