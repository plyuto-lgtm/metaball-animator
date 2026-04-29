import type { Project } from '../model/types';
import { bakeFrame, type BakedFrame } from './bake';
import { drawBakedFrame } from './svg';

export interface VideoExportOptions {
  /** Solid background painted before each frame's geometry. Pass null
   *  to keep the canvas transparent — note that most codecs don't store
   *  alpha, so the result will look black on playback. */
  background?: string | null;
  /** Override the project's framerate. Output frame count stays the
   *  same (`proj.duration`); the wall-clock playback speed scales with
   *  this value. */
  fps?: number;
  /** Bitrate in bits per second. Higher = bigger file + cleaner motion;
   *  ignored on codecs/browsers that don't honor it. */
  videoBitsPerSecond?: number;
  /** Optional progress callback in [0,1]. Fires once per frame drawn. */
  onProgress?: (pct: number) => void;
}

export interface VideoExportResult {
  blob: Blob;
  /** Lowercase file extension matching the codec we actually got
   *  (`mp4` on Safari, `webm` everywhere else). */
  ext: string;
  /** Reported MIME type of the blob — useful for diagnostic logging. */
  mime: string;
}

/** Records the project as a video by drawing each baked frame onto an
 *  offscreen canvas and capturing a stream from it via MediaRecorder.
 *
 *  Codec preference goes MP4 → WebM. Chrome currently exposes only WebM
 *  through MediaRecorder; Safari supports MP4 natively. The caller gets
 *  the actual extension back so the download filename stays honest. */
export async function exportVideo(
  proj: Project,
  opts: VideoExportOptions = {},
): Promise<VideoExportResult> {
  const W = proj.viewport.width;
  const H = proj.viewport.height;
  const fps = opts.fps ?? proj.fps;
  // Wall-clock seconds the project intends. Output gets the same length
  // regardless of `fps` — only the per-second sample rate changes.
  const wallClockSeconds = proj.duration / proj.fps;
  // Total frames to render at the chosen output fps. Resamples the
  // source timeline at fractional positions when `fps !== proj.fps`,
  // which `interpolateKeyframes` handles natively.
  const totalFrames = Math.max(1, Math.round(wallClockSeconds * fps));

  const candidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const mime = candidates.find(m => {
    try { return MediaRecorder.isTypeSupported(m); } catch { return false; }
  });
  if (!mime) throw new Error('This browser cannot record video (no supported MediaRecorder MIME type).');
  const ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D context for export canvas.');

  // Pre-bake the timeline so the per-frame loop is just rasterisation —
  // keeps frame timing tight and avoids the layout interpolation work
  // bleeding into MediaRecorder's sampling cadence. When the export fps
  // differs from the project's fps we resample: each output frame
  // samples the original timeline at a fractional position so the
  // wall-clock duration is preserved.
  const ratio = proj.fps / fps;
  const frames: BakedFrame[] = [];
  for (let i = 0; i < totalFrames; i++) {
    frames.push(bakeFrame(proj, i * ratio));
  }

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: opts.videoBitsPerSecond ?? 8_000_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = (e) => reject((e as any).error ?? new Error('MediaRecorder error'));
  });

  recorder.start();

  // Paint the first frame immediately so the recorder doesn't sample a
  // blank canvas at t=0.
  paintFrame(0);

  const frameMs = 1000 / fps;
  await new Promise<void>((resolve) => {
    let i = 1;
    const tick = () => {
      if (i >= frames.length) {
        // Hold the final frame on screen for one extra sample period
        // before stopping — without this MediaRecorder sometimes drops
        // the last frame, leaving the video visibly truncated.
        setTimeout(() => {
          if (recorder.state === 'recording') recorder.stop();
          resolve();
        }, frameMs + 50);
        return;
      }
      paintFrame(i);
      opts.onProgress?.(i / (frames.length - 1));
      i++;
      setTimeout(tick, frameMs);
    };
    setTimeout(tick, frameMs);
  });

  await stopped;
  const blob = new Blob(chunks, { type: mime });
  return { blob, ext, mime };

  function paintFrame(i: number) {
    if (opts.background === null || opts.background === undefined) {
      ctx!.clearRect(0, 0, W, H);
    } else {
      ctx!.fillStyle = opts.background;
      ctx!.fillRect(0, 0, W, H);
    }
    drawBakedFrame(ctx!, frames[i], proj);
  }
}

/** Returns true when the current browser can record at least one of our
 *  preferred MIME types. Used to gate / disable the Video option in the
 *  export modal on environments where it would just throw. */
export function isVideoExportSupported(): boolean {
  if (typeof MediaRecorder === 'undefined') return false;
  const candidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  return candidates.some(m => {
    try { return MediaRecorder.isTypeSupported(m); } catch { return false; }
  });
}

/** Sniff which extension the browser will actually produce, so the
 *  modal can show "MP4" vs "WebM" in the option description without
 *  starting an actual recording. */
export function probeVideoExt(): 'mp4' | 'webm' | null {
  if (typeof MediaRecorder === 'undefined') return null;
  if (MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42E01E') ||
      MediaRecorder.isTypeSupported('video/mp4')) return 'mp4';
  if (MediaRecorder.isTypeSupported('video/webm')) return 'webm';
  return null;
}
