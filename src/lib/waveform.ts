/**
 * Decodes an audio or video Blob using Web Audio API and downsamples it
 * into normalized peak values (0..1) for crisp timeline waveform rendering.
 */
export async function extractAudioPeaks(
  file: Blob,
  bucketCount = 240
): Promise<number[]> {
  if (typeof window === "undefined") return [];
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return [];

  let ctx: AudioContext | null = null;
  try {
    const arrayBuffer = await file.arrayBuffer();
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));

    const channelData = audioBuffer.getChannelData(0);
    if (!channelData || channelData.length === 0) return [];

    const totalSamples = channelData.length;
    const samplesPerBucket = Math.max(1, Math.floor(totalSamples / bucketCount));
    const rawPeaks: number[] = [];
    let maxPeak = 0.001;

    for (let i = 0; i < bucketCount; i++) {
      const start = i * samplesPerBucket;
      if (start >= totalSamples) break;
      const end = Math.min(totalSamples, start + samplesPerBucket);
      // Sample with stride for fast decoding on long files
      const stride = Math.max(1, Math.floor((end - start) / 64));
      let peak = 0;
      for (let j = start; j < end; j += stride) {
        const abs = Math.abs(channelData[j]);
        if (abs > peak) peak = abs;
      }
      rawPeaks.push(peak);
      if (peak > maxPeak) maxPeak = peak;
    }

    return rawPeaks.map((p) => Number((p / maxPeak).toFixed(3)));
  } catch {
    // Video without audio track or unsupported codec — fail silently
    return [];
  } finally {
    if (ctx) {
      ctx.close().catch(() => {});
    }
  }
}
