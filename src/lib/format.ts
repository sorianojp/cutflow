export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe - Math.floor(safe)) * 30);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}:${String(frames).padStart(2, "0")}`;
}

export function formatShortDuration(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  if (mins > 0) {
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }
  return `${safe.toFixed(1)}s`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function findSnapTarget(
  candidateTime: number,
  snapPoints: number[],
  thresholdSeconds: number
): { time: number; snapped: boolean; snapPoint: number | null } {
  let closestPoint: number | null = null;
  let minDiff = thresholdSeconds;

  for (const pt of snapPoints) {
    const diff = Math.abs(candidateTime - pt);
    if (diff <= minDiff) {
      minDiff = diff;
      closestPoint = pt;
    }
  }

  if (closestPoint !== null) {
    return { time: closestPoint, snapped: true, snapPoint: closestPoint };
  }
  return { time: candidateTime, snapped: false, snapPoint: null };
}
