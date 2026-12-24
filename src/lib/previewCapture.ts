export interface CapturedFrame {
  /** Base64 image data without the data: prefix */
  data: string;
  mimeType: string;
  time: number;
}

type CaptureFn = (time: number) => Promise<CapturedFrame>;

let capture: CaptureFn | null = null;

/** Called by PreviewPlayer, which owns the canvas and the media elements. */
export function registerPreviewCapture(fn: CaptureFn): () => void {
  capture = fn;
  return () => {
    if (capture === fn) capture = null;
  };
}

export function capturePreviewFrame(time: number): Promise<CapturedFrame> {
  if (!capture) return Promise.reject(new Error("The preview is not ready"));
  return capture(time);
}
