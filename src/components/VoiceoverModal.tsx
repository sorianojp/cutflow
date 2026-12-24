"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Mic, Square, X } from "lucide-react";
import { useEditorStore } from "@/store/useEditorStore";
import { extractAudioPeaks } from "@/lib/waveform";
import { formatTimecode, generateId } from "@/lib/format";

interface VoiceoverModalProps {
  open: boolean;
  onClose: () => void;
}

type RecorderPhase = "idle" | "countdown" | "recording" | "processing";

function pickRecorderMimeType(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === "undefined") {
    return { mimeType: "audio/webm", ext: "webm" };
  }
  const candidates = [
    { mimeType: "audio/webm;codecs=opus", ext: "webm" },
    { mimeType: "audio/webm", ext: "webm" },
    { mimeType: "audio/mp4", ext: "m4a" },
    { mimeType: "audio/ogg;codecs=opus", ext: "ogg" },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: "", ext: "webm" };
}

export function VoiceoverModal({ open, onClose }: VoiceoverModalProps) {
  const currentTime = useEditorStore((s) => s.currentTime);
  const addAsset = useEditorStore((s) => s.addAsset);
  const addVoiceoverClipFromAsset = useEditorStore((s) => s.addVoiceoverClipFromAsset);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setCurrentTime = useEditorStore((s) => s.setCurrentTime);

  const [phase, setPhase] = useState<RecorderPhase>("idle");
  const [countdownVal, setCountdownVal] = useState(3);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [level, setLevel] = useState(0); // 0..1 RMS
  const [syncPlayback, setSyncPlayback] = useState(true);
  const [useCountdown, setUseCountdown] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recStartTsRef = useRef<number>(0);
  const timelineStartRef = useRef<number>(0);
  const takeCountRef = useRef<number>(1);

  const cleanupMedia = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setLevel(0);
  };

  useEffect(() => {
    if (!open) {
      cleanupMedia();
      setPhase("idle");
      setElapsedSec(0);
      setErrorMsg("");
    }
    return () => cleanupMedia();
  }, [open]);

  if (!open) return null;

  const beginRecording = (stream: MediaStream, startTimelineTime: number) => {
    const { mimeType, ext } = pickRecorderMimeType();
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);

    chunksRef.current = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
    };

    recorder.onstop = async () => {
      setPhase("processing");
      setIsPlaying(false);
      const elapsed = Math.max(0.25, (performance.now() - recStartTsRef.current) / 1000);
      const finalBlob = new Blob(chunksRef.current, {
        type: mimeType || "audio/webm",
      });
      cleanupMedia();

      try {
        const takeNum = takeCountRef.current++;
        const fileName = `Voiceover_${takeNum}.${ext}`;
        const file = new File([finalBlob], fileName, { type: finalBlob.type });
        const url = URL.createObjectURL(file);
        const peaks = await extractAudioPeaks(file, 240);

        const asset = {
          id: generateId("vo"),
          name: fileName,
          type: "audio" as const,
          url,
          file,
          duration: Number(elapsed.toFixed(3)),
          hasAudio: true,
          waveformPeaks: peaks,
        };

        addAsset(asset);
        addVoiceoverClipFromAsset(asset.id, startTimelineTime);
        setCurrentTime(startTimelineTime);
        setPhase("idle");
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to save voiceover");
        setPhase("idle");
      }
    };

    // Live audio input level meter via AnalyserNode
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        audioCtxRef.current = ctx;

        const data = new Uint8Array(analyser.frequencyBinCount);
        const meterTick = () => {
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);
          setLevel(Math.min(1, rms * 4.5));
          setElapsedSec((performance.now() - recStartTsRef.current) / 1000);
          rafRef.current = requestAnimationFrame(meterTick);
        };
        rafRef.current = requestAnimationFrame(meterTick);
      }
    } catch {
      // meter optional
    }

    recStartTsRef.current = performance.now();
    recorderRef.current = recorder;
    recorder.start(100);
    setPhase("recording");
    if (syncPlayback) {
      setCurrentTime(startTimelineTime);
      setIsPlaying(true);
    }
  };

  const handleStart = async () => {
    setErrorMsg("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setErrorMsg("Microphone recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      timelineStartRef.current = useEditorStore.getState().currentTime;

      if (useCountdown) {
        setPhase("countdown");
        setCountdownVal(3);
        let remaining = 3;
        countdownTimerRef.current = setInterval(() => {
          remaining -= 1;
          if (remaining <= 0) {
            if (countdownTimerRef.current) {
              clearInterval(countdownTimerRef.current);
              countdownTimerRef.current = null;
            }
            beginRecording(stream, timelineStartRef.current);
          } else {
            setCountdownVal(remaining);
          }
        }, 1000);
      } else {
        beginRecording(stream, timelineStartRef.current);
      }
    } catch (err) {
      cleanupMedia();
      setErrorMsg(
        err instanceof Error
          ? `Microphone access denied: ${err.message}`
          : "Could not access microphone."
      );
    }
  };

  const handleStop = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      cleanupMedia();
      setPhase("idle");
    }
  };

  const handleClose = () => {
    if (phase === "recording" || phase === "countdown") {
      setIsPlaying(false);
      cleanupMedia();
      setPhase("idle");
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#161920] border border-[#2a2f3d] shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#242834] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Mic className="w-4 h-4 text-rose-400" />
            Voiceover Recorder
          </h2>
          <button
            onClick={handleClose}
            disabled={phase === "processing"}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#252a36] disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Status Display */}
          <div className="rounded-xl bg-[#101319] border border-[#232836] p-4 flex flex-col items-center justify-center gap-2.5 min-h-[116px]">
            {phase === "countdown" ? (
              <div className="text-center">
                <p className="text-4xl font-black font-mono text-[#00d4ff] animate-pulse">
                  {countdownVal}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">Get ready to speak…</p>
              </div>
            ) : phase === "recording" ? (
              <>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                  <span className="font-mono text-lg font-bold text-white">
                    {formatTimecode(elapsedSec)}
                  </span>
                </div>
                {/* Live Input Level Meter */}
                <div className="w-full h-2.5 rounded-full bg-[#1e2330] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
                    style={{ width: `${Math.max(4, Math.round(level * 100))}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Recording onto audio track from {formatTimecode(timelineStartRef.current)}
                </p>
              </>
            ) : phase === "processing" ? (
              <p className="text-xs text-slate-300">Decoding waveform & adding to timeline…</p>
            ) : (
              <>
                <div className="w-11 h-11 rounded-full bg-rose-500/15 border border-rose-500/35 flex items-center justify-center">
                  <Mic className="w-5 h-5 text-rose-400" />
                </div>
                <p className="text-xs text-slate-300">
                  Insert at playhead{" "}
                  <span className="font-mono text-[#00d4ff]">
                    {formatTimecode(currentTime)}
                  </span>
                </p>
              </>
            )}
          </div>

          {/* Options */}
          {phase === "idle" && (
            <div className="space-y-2 text-xs text-slate-300">
              <label className="flex items-center justify-between cursor-pointer">
                <span>Play timeline while recording</span>
                <input
                  type="checkbox"
                  checked={syncPlayback}
                  onChange={(e) => setSyncPlayback(e.target.checked)}
                  className="accent-[#00d4ff] w-3.5 h-3.5"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>3-second countdown</span>
                <input
                  type="checkbox"
                  checked={useCountdown}
                  onChange={(e) => setUseCountdown(e.target.checked)}
                  className="accent-[#00d4ff] w-3.5 h-3.5"
                />
              </label>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-2.5 flex items-start gap-2 text-rose-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#242834] flex items-center justify-end gap-2 bg-[#13161c]">
          <button
            onClick={handleClose}
            disabled={phase === "processing"}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-[#232734] disabled:opacity-40 cursor-pointer"
          >
            Cancel
          </button>

          {phase === "recording" ? (
            <button
              onClick={handleStop}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Stop & Add
            </button>
          ) : (
            <button
              onClick={handleStart}
              disabled={phase !== "idle"}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              Start Recording
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
