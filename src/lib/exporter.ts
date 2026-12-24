import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import {
  AspectRatio,
  BrandKit,
  ExportSettings,
  getCanvasDimensions,
  MediaAsset,
  TimelineClip,
  Track,
} from "@/types/editor";
import { renderTextClipToCanvas } from "@/lib/textRenderer";
import { buildAudioMixFilter, buildClipAudioFilter, getAudibleClips } from "@/lib/exportAudio";
import { planVisualLayer } from "@/lib/exportMotion";
import { buildTextFilter, planTextFrames, TextFramePlan } from "@/lib/exportText";
import { findTransitionPredecessor, getTransitionLength } from "@/lib/transitions";
import { renderWatermarkToCanvas } from "@/lib/brandKit";

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoaded = false;

async function getFFmpeg(
  onProgress?: (ratio: number) => void,
  onLog?: (msg: string) => void
): Promise<FFmpeg> {
  if (!ffmpegInstance) {
    ffmpegInstance = new FFmpeg();
  }

  ffmpegInstance.on("log", ({ message }) => {
    onLog?.(message);
  });

  ffmpegInstance.on("progress", ({ progress }) => {
    if (Number.isFinite(progress)) {
      onProgress?.(Math.min(1, Math.max(0, progress)));
    }
  });

  if (!ffmpegLoaded) {
    onLog?.("Loading FFmpeg.wasm core (~30 MB, cached by browser)...");
    const baseURL = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd";
    await ffmpegInstance.load({
      coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
    });
    ffmpegLoaded = true;
  }

  return ffmpegInstance;
}

/** True when the file has a sound stream FFmpeg can decode. */
async function hasDecodableAudio(ffmpeg: FFmpeg, fileName: string): Promise<boolean> {
  const exitCode = await ffmpeg.exec([
    "-t", "0.1", "-i", fileName, "-map", "0:a:0", "-f", "null", "-",
  ]);
  return exitCode === 0;
}

function getFileExtension(name: string, type: MediaAsset["type"]): string {
  const parts = name.split(".");
  if (parts.length > 1) {
    const ext = parts.pop()!.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (ext) return ext;
  }
  if (type === "audio") return "wav";
  if (type === "image") return "png";
  return "mp4";
}

export interface ExportTimelineParams {
  assets: MediaAsset[];
  tracks: Track[];
  clips: TimelineClip[];
  brandKit?: BrandKit;
  aspectRatio: AspectRatio;
  settings: ExportSettings;
  onProgress?: (ratio: number) => void;
  onLog?: (msg: string) => void;
}

export async function exportTimelineToMp4({
  assets,
  tracks,
  clips,
  brandKit,
  aspectRatio,
  settings,
  onProgress,
  onLog,
}: ExportTimelineParams): Promise<Blob> {
  if (clips.length === 0) {
    throw new Error("Timeline is empty. Add at least one clip before exporting.");
  }

  const totalDuration = clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
  if (totalDuration <= 0) {
    throw new Error("Timeline duration must be greater than 0.");
  }

  // Audio checks also run FFmpeg; only the real encode should move the progress bar
  let encoding = false;
  const ffmpeg = await getFFmpeg((ratio) => {
    if (encoding) onProgress?.(ratio);
  }, onLog);
  const { width, height } = getCanvasDimensions(aspectRatio, settings.resolution);
  const fps = settings.fps;

  const assetById = new Map(assets.map((a) => [a.id, a]));

  // Write referenced media assets into FFmpeg virtual FS
  const writtenFiles: string[] = [];
  const assetFileMap = new Map<string, string>();
  let assetIndex = 0;

  for (const clip of clips) {
    if (clip.type === "text" || assetFileMap.has(clip.assetId)) continue;
    const asset = assetById.get(clip.assetId);
    if (!asset) continue;
    const ext = getFileExtension(asset.name, asset.type);
    const virtualName = `asset_${assetIndex++}.${ext}`;
    onLog?.(`Staging ${asset.name}...`);
    const data = await fetchFile(asset.file);
    await ffmpeg.writeFile(virtualName, data);
    assetFileMap.set(asset.id, virtualName);
    writtenFiles.push(virtualName);
  }

  // Draw text clips into transparent PNGs with the preview renderer (100% WYSIWYG)
  const textTracksBottomUp = tracks
    .filter((t) => t.type === "text" && !t.hidden)
    .slice()
    .reverse();

  const orderedTextClips: TimelineClip[] = [];
  for (const track of textTracksBottomUp) {
    const trackClips = clips
      .filter((c) => c.trackId === track.id && c.type === "text" && c.textStyle)
      .sort((a, b) => a.start - b.start);
    orderedTextClips.push(...trackClips);
  }

  const textLayers: Array<{ clip: TimelineClip; pattern: string; plan: TextFramePlan }> = [];
  const textCanvas = orderedTextClips.length > 0 ? document.createElement("canvas") : null;
  if (textCanvas) {
    onLog?.("Drawing text...");
    textCanvas.width = width;
    textCanvas.height = height;
  }
  const textCtx = textCanvas?.getContext("2d");
  for (let i = 0; textCanvas && textCtx && i < orderedTextClips.length; i++) {
    const clip = orderedTextClips[i];
    const plan = planTextFrames(clip, fps);
    for (let frame = 0; frame < plan.times.length; frame++) {
      textCtx.clearRect(0, 0, width, height);
      renderTextClipToCanvas(textCtx, clip, width, height, plan.times[frame], false);
      const blob = await new Promise<Blob | null>((resolve) =>
        textCanvas.toBlob(resolve, "image/png")
      );
      if (!blob) throw new Error(`Could not draw text clip "${clip.name}"`);
      const virtualName = `text_${i}_${frame}.png`;
      await ffmpeg.writeFile(virtualName, await fetchFile(blob));
      writtenFiles.push(virtualName);
    }
    textLayers.push({ clip, pattern: `text_${i}_%d.png`, plan });
  }

  // Order video clips bottom-to-top by track order so upper tracks overlay lower ones
  const videoTracksBottomUp = tracks
    .filter((t) => t.type === "video" && !t.hidden)
    .slice()
    .reverse();

  const orderedVisualClips: TimelineClip[] = [];
  // Clip id -> following clip whose transition holds this clip's last frame
  const transitionNext = new Map<string, TimelineClip>();
  for (const track of videoTracksBottomUp) {
    const trackClips = clips
      .filter((c) => c.trackId === track.id && (c.type === "video" || c.type === "image"))
      .sort((a, b) => a.start - b.start);
    orderedVisualClips.push(...trackClips);
    for (const clip of trackClips) {
      if (getTransitionLength(clip) === 0) continue;
      const previous = findTransitionPredecessor(clip, trackClips);
      if (previous && !transitionNext.has(previous.id)) transitionNext.set(previous.id, clip);
    }
  }

  // Referencing a missing audio stream fails the whole export, so check videos first
  const audibleClips: TimelineClip[] = [];
  const videoHasAudio = new Map<string, boolean>();
  for (const clip of getAudibleClips(clips, tracks)) {
    const fileName = assetFileMap.get(clip.assetId);
    if (!fileName) continue;
    if (clip.type === "video") {
      if (!videoHasAudio.has(clip.assetId)) {
        videoHasAudio.set(clip.assetId, await hasDecodableAudio(ffmpeg, fileName));
      }
      if (!videoHasAudio.get(clip.assetId)) continue;
    }
    audibleClips.push(clip);
  }

  const inputArgs: string[] = [];
  const filterParts: string[] = [];

  // Base black canvas stream
  filterParts.push(
    `color=c=black:s=${width}x${height}:r=${fps}:d=${totalDuration.toFixed(3)}[base]`
  );

  let inputIdx = 0;
  let lastVideoLabel = "base";

  const visualLayers = orderedVisualClips
    .filter((clip) => assetFileMap.has(clip.assetId))
    .map((clip, index) => ({
      clip,
      fileName: assetFileMap.get(clip.assetId)!,
      plan: planVisualLayer({
        clip,
        next: transitionNext.get(clip.id),
        index,
        width,
        height,
        fps,
      }),
    }));

  // 4:2:0 overlays snap to even pixels, which makes slow motion judder. Pay for
  // 4:4:4 compositing only when something actually moves.
  const overlayFormat = visualLayers.some((l) => l.plan.moves) ? "yuv444" : "yuv420";

  for (let i = 0; i < visualLayers.length; i++) {
    const { clip, fileName, plan } = visualLayers[i];

    if (clip.type === "image") {
      inputArgs.push(
        "-loop",
        "1",
        "-framerate",
        String(fps),
        "-t",
        plan.visibleDuration.toFixed(3),
        "-i",
        fileName
      );
    } else {
      const sourceDur = Math.max(0.1, clip.duration * clip.speed);
      inputArgs.push(
        "-ss",
        clip.sourceStart.toFixed(3),
        "-t",
        sourceDur.toFixed(3),
        "-i",
        fileName
      );
    }

    if (plan.commandFile) {
      await ffmpeg.writeFile(plan.commandFile.name, plan.commandFile.content);
      writtenFiles.push(plan.commandFile.name);
    }

    filterParts.push(`[${inputIdx}:v]${plan.prepareFilter}[vp_${i}]`);
    filterParts.push(
      `[${lastVideoLabel}][vp_${i}]overlay=${plan.overlayOptions}:format=${overlayFormat}[vo_${i}]`
    );

    lastVideoLabel = `vo_${i}`;
    inputIdx++;
  }

  // Composite text/caption PNG overlays on top of video
  for (let i = 0; i < textLayers.length; i++) {
    const { clip, pattern, plan } = textLayers[i];
    inputArgs.push("-framerate", String(fps), "-start_number", "0", "-i", pattern);
    filterParts.push(`[${inputIdx}:v]${buildTextFilter(plan, fps)}[tp_${i}]`);
    filterParts.push(
      `[${lastVideoLabel}][tp_${i}]overlay=0:0:enable='gte(t,${clip.start.toFixed(
        6
      )})*lt(t,${(clip.start + clip.duration).toFixed(
        6
      )})':eof_action=repeat:format=${overlayFormat}[to_${i}]`
    );

    lastVideoLabel = `to_${i}`;
    inputIdx++;
  }

  // Optional persistent Brand Watermark PNG overlay across full duration
  if (brandKit?.enabled && (brandKit.handle.trim() || brandKit.logoDataUrl)) {
    let logoImg: HTMLImageElement | null = null;
    if (brandKit.logoDataUrl) {
      logoImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = brandKit.logoDataUrl!;
      });
    }
    const wmCanvas = document.createElement("canvas");
    wmCanvas.width = width;
    wmCanvas.height = height;
    const wmCtx = wmCanvas.getContext("2d");
    if (wmCtx) {
      renderWatermarkToCanvas(wmCtx, brandKit, width, height, logoImg);
      const wmBlob = await new Promise<Blob | null>((resolve) =>
        wmCanvas.toBlob(resolve, "image/png")
      );
      if (wmBlob) {
        const wmName = "brand_watermark.png";
        await ffmpeg.writeFile(wmName, await fetchFile(wmBlob));
        writtenFiles.push(wmName);
        inputArgs.push("-loop", "1", "-t", totalDuration.toFixed(3), "-i", wmName);
        filterParts.push(
          `[${lastVideoLabel}][${inputIdx}:v]overlay=0:0:shortest=1:format=${overlayFormat}[v_brand]`
        );
        lastVideoLabel = "v_brand";
        inputIdx++;
      }
    }
  }

  // Audio mixing
  const audioLabels: string[] = [];
  for (let i = 0; i < audibleClips.length; i++) {
    const clip = audibleClips[i];
    const sourceDur = Math.max(0.1, clip.duration * clip.speed);
    inputArgs.push(
      "-ss",
      clip.sourceStart.toFixed(3),
      "-t",
      sourceDur.toFixed(3),
      "-vn",
      "-i",
      assetFileMap.get(clip.assetId)!
    );
    filterParts.push(`[${inputIdx}:a:0]${buildClipAudioFilter(clip)}[ap_${i}]`);
    audioLabels.push(`ap_${i}`);
    inputIdx++;
  }

  const hasAudioOutput = audioLabels.length > 0;
  if (hasAudioOutput) filterParts.push(buildAudioMixFilter(audioLabels, totalDuration));

  const outputName = "output.mp4";
  const ffmpegArgs = [
    ...inputArgs,
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    `[${lastVideoLabel}]`,
    ...(hasAudioOutput ? ["-map", "[aout]"] : []),
    "-t",
    totalDuration.toFixed(3),
    "-r",
    String(fps),
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    ...(hasAudioOutput ? ["-c:a", "aac", "-b:a", "192k"] : []),
    "-movflags",
    "+faststart",
    "-y",
    outputName,
  ];

  onLog?.("Encoding MP4 in browser...");
  encoding = true;
  const exitCode = await ffmpeg.exec(ffmpegArgs).finally(() => {
    encoding = false;
  });
  if (exitCode !== 0) {
    throw new Error(`FFmpeg exited with code ${exitCode}`);
  }

  const outputData = await ffmpeg.readFile(outputName);

  // Clean up virtual FS
  for (const f of [...writtenFiles, outputName]) {
    try {
      await ffmpeg.deleteFile(f);
    } catch {
      // ignore cleanup errors
    }
  }

  const bytes =
    typeof outputData === "string"
      ? new TextEncoder().encode(outputData)
      : new Uint8Array(outputData);
  return new Blob([bytes], { type: "video/mp4" });
}
