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
import { buildFFmpegColorFilter } from "@/lib/filters";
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

  const ffmpeg = await getFFmpeg(onProgress, onLog);
  const { width, height } = getCanvasDimensions(aspectRatio, settings.resolution);
  const fps = settings.fps;

  const assetById = new Map(assets.map((a) => [a.id, a]));
  const trackById = new Map(tracks.map((t) => [t.id, t]));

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

  // Render active text clips into transparent PNG overlays for 100% WYSIWYG export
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

  const textFileMap = new Map<string, string>();
  for (let i = 0; i < orderedTextClips.length; i++) {
    const clip = orderedTextClips[i];
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      // Render steady-state frame (middle of clip) for crisp PNG overlay
      renderTextClipToCanvas(ctx, clip, width, height, clip.duration / 2, false);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png")
      );
      if (blob) {
        const virtualName = `text_${i}.png`;
        const data = await fetchFile(blob);
        await ffmpeg.writeFile(virtualName, data);
        textFileMap.set(clip.id, virtualName);
        writtenFiles.push(virtualName);
      }
    }
  }

  // Order video clips bottom-to-top by track order so upper tracks overlay lower ones
  const videoTracksBottomUp = tracks
    .filter((t) => t.type === "video" && !t.hidden)
    .slice()
    .reverse();

  const orderedVisualClips: TimelineClip[] = [];
  for (const track of videoTracksBottomUp) {
    const trackClips = clips
      .filter((c) => c.trackId === track.id && (c.type === "video" || c.type === "image"))
      .sort((a, b) => a.start - b.start);
    orderedVisualClips.push(...trackClips);
  }

  // Active audio clips (from non-muted audio tracks)
  const activeAudioClips = clips.filter((c) => {
    const track = trackById.get(c.trackId);
    return track && !track.muted && c.type === "audio" && c.volume > 0;
  });

  const inputArgs: string[] = [];
  const filterParts: string[] = [];

  // Base black canvas stream
  filterParts.push(
    `color=c=black:s=${width}x${height}:r=${fps}:d=${totalDuration.toFixed(3)}[base]`
  );

  let inputIdx = 0;
  let lastVideoLabel = "base";

  for (let i = 0; i < orderedVisualClips.length; i++) {
    const clip = orderedVisualClips[i];
    const fileName = assetFileMap.get(clip.assetId);
    if (!fileName) continue;

    if (clip.type === "image") {
      inputArgs.push("-loop", "1", "-t", clip.duration.toFixed(3), "-i", fileName);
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

    const baseTf =
      clip.keyframes.length > 0
        ? clip.keyframes[0]
        : { x: clip.positionX ?? 0, y: clip.positionY ?? 0, scale: clip.scale, opacity: clip.opacity };
    const scaledW = Math.max(2, Math.round((width * baseTf.scale) / 2) * 2);
    const scaledH = Math.max(2, Math.round((height * baseTf.scale) / 2) * 2);
    const offsetX = Math.round(baseTf.x * width);
    const offsetY = Math.round(baseTf.y * height);
    const vPrep = `vp_${i}`;
    const vOut = `vo_${i}`;

    const ptsExpr =
      clip.type === "image"
        ? `PTS-STARTPTS+${clip.start.toFixed(3)}/TB`
        : `(PTS-STARTPTS)/${clip.speed.toFixed(3)}+${clip.start.toFixed(3)}/TB`;

    const colorFilter = buildFFmpegColorFilter(clip.color);
    const colorChain = colorFilter ? `,${colorFilter}` : "";
    const effectiveFadeIn = Math.max(
      clip.fadeIn,
      (clip.transitionIn ?? "none") !== "none" ? clip.transitionDuration ?? 0.5 : 0
    );
    const fadeInFilter =
      effectiveFadeIn > 0.01 ? `,fade=t=in:st=0:d=${effectiveFadeIn.toFixed(2)}:alpha=1` : "";
    const fadeOutFilter =
      clip.fadeOut > 0.01
        ? `,fade=t=out:st=${Math.max(0, clip.duration - clip.fadeOut).toFixed(
            2
          )}:d=${clip.fadeOut.toFixed(2)}:alpha=1`
        : "";

    filterParts.push(
      `[${inputIdx}:v]scale=${scaledW}:${scaledH}:force_original_aspect_ratio=decrease${colorChain},format=rgba,colorchannelmixer=aa=${baseTf.opacity.toFixed(
        2
      )}${fadeInFilter}${fadeOutFilter},setpts=${ptsExpr}[${vPrep}]`
    );
    filterParts.push(
      `[${lastVideoLabel}][${vPrep}]overlay=(W-w)/2+${offsetX}:(H-h)/2+${offsetY}:enable='between(t,${clip.start.toFixed(
        3
      )},${(clip.start + clip.duration).toFixed(3)})':eof_action=pass[${vOut}]`
    );

    lastVideoLabel = vOut;
    inputIdx++;
  }

  // Composite text/caption PNG overlays on top of video
  for (let i = 0; i < orderedTextClips.length; i++) {
    const clip = orderedTextClips[i];
    const fileName = textFileMap.get(clip.id);
    if (!fileName) continue;

    inputArgs.push("-loop", "1", "-t", clip.duration.toFixed(3), "-i", fileName);
    const tPrep = `tp_${i}`;
    const tOut = `to_${i}`;
    const anim = clip.textStyle?.animation ?? "none";
    const fadeDur = Math.min(0.28, clip.duration / 3);
    const fadeFilter =
      anim !== "none"
        ? `,fade=t=in:st=0:d=${fadeDur.toFixed(2)}:alpha=1,fade=t=out:st=${Math.max(
            0,
            clip.duration - fadeDur
          ).toFixed(2)}:d=${fadeDur.toFixed(2)}:alpha=1`
        : "";

    filterParts.push(
      `[${inputIdx}:v]format=rgba${fadeFilter},setpts=PTS-STARTPTS+${clip.start.toFixed(
        3
      )}/TB[${tPrep}]`
    );
    filterParts.push(
      `[${lastVideoLabel}][${tPrep}]overlay=0:0:enable='between(t,${clip.start.toFixed(
        3
      )},${(clip.start + clip.duration).toFixed(3)})':eof_action=pass[${tOut}]`
    );

    lastVideoLabel = tOut;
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
          `[${lastVideoLabel}][${inputIdx}:v]overlay=0:0:shortest=1[v_brand]`
        );
        lastVideoLabel = "v_brand";
        inputIdx++;
      }
    }
  }

  // Audio mixing
  const audioLabels: string[] = [];
  for (let i = 0; i < activeAudioClips.length; i++) {
    const clip = activeAudioClips[i];
    const fileName = assetFileMap.get(clip.assetId);
    if (!fileName) continue;

    const sourceDur = Math.max(0.1, clip.duration * clip.speed);
    inputArgs.push(
      "-ss",
      clip.sourceStart.toFixed(3),
      "-t",
      sourceDur.toFixed(3),
      "-i",
      fileName
    );

    const delayMs = Math.max(0, Math.round(clip.start * 1000));
    const aLabel = `ap_${i}`;
    const tempo = Math.min(2, Math.max(0.5, clip.speed));
    const tempoFilter = Math.abs(tempo - 1) > 0.01 ? `,atempo=${tempo.toFixed(2)}` : "";
    const afadeIn =
      clip.fadeIn > 0.01 ? `,afade=t=in:st=0:d=${clip.fadeIn.toFixed(2)}` : "";
    const afadeOut =
      clip.fadeOut > 0.01
        ? `,afade=t=out:st=${Math.max(0, clip.duration - clip.fadeOut).toFixed(
            2
          )}:d=${clip.fadeOut.toFixed(2)}`
        : "";

    filterParts.push(
      `[${inputIdx}:a]volume=${clip.volume.toFixed(2)}${tempoFilter}${afadeIn}${afadeOut},adelay=${delayMs}|${delayMs}[${aLabel}]`
    );
    audioLabels.push(`[${aLabel}]`);
    inputIdx++;
  }

  let hasAudioOutput = false;
  if (audioLabels.length === 1) {
    filterParts.push(`${audioLabels[0]}apad=whole_dur=${totalDuration.toFixed(3)}[aout]`);
    hasAudioOutput = true;
  } else if (audioLabels.length > 1) {
    filterParts.push(
      `${audioLabels.join("")}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=0,apad=whole_dur=${totalDuration.toFixed(
        3
      )}[aout]`
    );
    hasAudioOutput = true;
  }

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
  const exitCode = await ffmpeg.exec(ffmpegArgs);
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
