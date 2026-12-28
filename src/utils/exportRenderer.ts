import type {
  AspectRatio,
  MusicSettings,
  SubtitleCue,
  SubtitleSettings,
  TimelineClip,
} from "../types/cutia";
import { CutiaMusicPlayer } from "./musicEngine";

export function drawSubtitleOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  text: string,
  settings: SubtitleSettings,
): void {
  if (!settings.enabled || !text.trim()) return;

  const baseSize = Math.round((height / 24) * settings.size);
  const y = Math.round((height * settings.positionY) / 100);
  const maxWidth = width * 0.84;

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (settings.style === "tiktok") {
    ctx.font = `800 ${baseSize}px "Plus Jakarta Sans", sans-serif`;
  } else if (settings.style === "neon") {
    ctx.font = `700 ${baseSize}px "Plus Jakarta Sans", sans-serif`;
  } else if (settings.style === "youtube") {
    ctx.font = `600 ${Math.round(baseSize * 0.88)}px "DM Sans", sans-serif`;
  } else {
    ctx.font = `500 ${Math.round(baseSize * 0.82)}px "DM Sans", sans-serif`;
  }

  // Word wrap
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  const lineHeight = baseSize * 1.24;
  const startY = y - ((lines.length - 1) * lineHeight) / 2;

  lines.forEach((line, i) => {
    const ly = startY + i * lineHeight;
    if (settings.style === "tiktok") {
      ctx.lineWidth = Math.max(4, Math.round(baseSize * 0.16));
      ctx.strokeStyle = "#090B10";
      ctx.lineJoin = "round";
      ctx.strokeText(line.toUpperCase(), width / 2, ly);
      ctx.fillStyle = "#FDE047";
      ctx.fillText(line.toUpperCase(), width / 2, ly);
    } else if (settings.style === "neon") {
      ctx.shadowColor = "#38BDF8";
      ctx.shadowBlur = 16;
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#0F172A";
      ctx.strokeText(line, width / 2, ly);
      ctx.fillStyle = "#E0F2FE";
      ctx.fillText(line, width / 2, ly);
    } else if (settings.style === "youtube") {
      const m = ctx.measureText(line);
      const padX = Math.round(baseSize * 0.45);
      const padY = Math.round(baseSize * 0.25);
      ctx.fillStyle = "rgba(10, 12, 18, 0.82)";
      ctx.fillRect(width / 2 - m.width / 2 - padX, ly - baseSize * 0.5 - padY * 0.5, m.width + padX * 2, baseSize + padY);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(line, width / 2, ly);
    } else {
      ctx.shadowColor = "rgba(0,0,0,0.85)";
      ctx.shadowBlur = 8;
      ctx.fillStyle = "#F8FAFC";
      ctx.fillText(line, width / 2, ly);
    }
  });

  ctx.restore();
}

function drawVideoCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  zoom = 1,
): void {
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const srcRatio = vw / vh;
  const dstRatio = dw / dh;

  let sw = vw;
  let sh = vh;
  let sx = 0;
  let sy = 0;

  if (srcRatio > dstRatio) {
    sw = vh * dstRatio;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / dstRatio;
    sy = (vh - sh) / 2;
  }

  if (zoom > 1) {
    const zw = sw / zoom;
    const zh = sh / zoom;
    sx += (sw - zw) / 2;
    sy += (sh - zh) / 2;
    sw = zw;
    sh = zh;
  }

  ctx.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh);
}

export interface ExportOptions {
  primaryUrl: string;
  secondaryUrl?: string | null;
  clips: TimelineClip[];
  subtitles: SubtitleCue[];
  subtitleSettings: SubtitleSettings;
  musicSettings: MusicSettings;
  customAudioBuffer: AudioBuffer | null;
  aspectRatio: AspectRatio;
  colorPreset?: "naturel" | "cinema" | "vibrant" | "contraste";
  exportQuality?: "standard" | "hq";
  onProgress: (percent: number, label: string) => void;
}

export function getColorFilterCss(preset?: "naturel" | "cinema" | "vibrant" | "contraste"): string {
  switch (preset) {
    case "cinema":
      return "contrast(1.12) saturate(0.92) sepia(0.08) brightness(0.96)";
    case "vibrant":
      return "contrast(1.08) saturate(1.28) brightness(1.03)";
    case "contraste":
      return "contrast(1.22) saturate(1.05)";
    default:
      return "none";
  }
}

export async function renderFinalWebm(opts: ExportOptions): Promise<Blob> {
  const width = opts.aspectRatio === "9:16" ? 720 : 1280;
  const height = opts.aspectRatio === "9:16" ? 1280 : 720;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  const mainVideo = document.createElement("video");
  mainVideo.src = opts.primaryUrl;
  mainVideo.playsInline = true;
  mainVideo.crossOrigin = "anonymous";
  mainVideo.preload = "auto";
  mainVideo.muted = false;
  mainVideo.volume = 1;

  let secVideo: HTMLVideoElement | null = null;
  if (opts.secondaryUrl) {
    secVideo = document.createElement("video");
    secVideo.src = opts.secondaryUrl;
    secVideo.playsInline = true;
    secVideo.crossOrigin = "anonymous";
    secVideo.preload = "auto";
    secVideo.muted = true;
  }

  await new Promise<void>((resolve, reject) => {
    mainVideo.onloadedmetadata = () => resolve();
    mainVideo.onerror = () => reject(new Error("Impossible de charger la vidéo principale pour l'export."));
  });

  if (secVideo) {
    await new Promise<void>((resolve) => {
      secVideo!.onloadedmetadata = () => resolve();
      secVideo!.onerror = () => resolve();
    });
  }

  const audioCtx = new AudioContext();
  await audioCtx.resume();
  const dest = audioCtx.createMediaStreamDestination();

  // Route main video audio with user-selected original volume
  try {
    const mainSource = audioCtx.createMediaElementSource(mainVideo);
    const mainGain = audioCtx.createGain();
    mainGain.gain.value = opts.musicSettings.originalVolume;
    mainSource.connect(mainGain);
    mainGain.connect(dest);
  } catch {
    // Video might have no audio track or already routed
  }

  // Mix background music directly into export stream
  const musicPlayer = new CutiaMusicPlayer();
  if (opts.customAudioBuffer) {
    musicPlayer.setCustomAudioBuffer(opts.customAudioBuffer);
  }
  if (opts.musicSettings.mood !== "none" && opts.musicSettings.musicVolume > 0) {
    musicPlayer.start(
      opts.musicSettings.mood,
      opts.musicSettings.bpm,
      opts.musicSettings.musicVolume,
      dest,
      audioCtx,
    );
  }

  const canvasStream = canvas.captureStream(30);
  const audioTrack = dest.stream.getAudioTracks()[0];
  if (audioTrack) canvasStream.addTrack(audioTrack);

  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
    ? "video/webm;codecs=vp9,opus"
    : MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
      ? "video/webm;codecs=vp8,opus"
      : "video/webm";

  const recorder = new MediaRecorder(canvasStream, {
    mimeType,
    videoBitsPerSecond: opts.exportQuality === "hq" ? 6_000_000 : 3_500_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const clipsToRender =
    opts.clips.length > 0
      ? opts.clips
      : [
          {
            id: "full",
            title: "Vidéo complète",
            start: 0,
            end: Math.min(mainVideo.duration || 10, 600),
            transition: "cut" as const,
            angle: "main" as const,
          },
        ];

  const totalDuration = clipsToRender.reduce((acc, c) => acc + Math.max(0.5, c.end - c.start), 0);
  let elapsedOutput = 0;

  recorder.start(150);

  try {
    for (let i = 0; i < clipsToRender.length; i++) {
      const clip = clipsToRender[i];
      const clipDuration = Math.max(0.5, clip.end - clip.start);

      mainVideo.currentTime = clip.start;
      await new Promise<void>((res) => {
        const done = () => res();
        mainVideo.onseeked = done;
        window.setTimeout(done, 400);
      });

      if (secVideo && Number.isFinite(secVideo.duration) && secVideo.duration > 0) {
        secVideo.currentTime = clip.start % secVideo.duration;
        await new Promise<void>((res) => {
          secVideo!.onseeked = () => res();
          window.setTimeout(res, 300);
        });
        void secVideo.play().catch(() => {});
      }

      await mainVideo.play().catch(() => {});

      const clipStartWall = performance.now();

      await new Promise<void>((resClip) => {
        const drawFrame = () => {
          const inClip = (performance.now() - clipStartWall) / 1000;
          const absTime = clip.start + inClip;
          const overall = elapsedOutput + inClip;

          opts.onProgress(
            Math.min(99, Math.round((overall / Math.max(0.5, totalDuration)) * 100)),
            `Rendu du clip ${i + 1}/${clipsToRender.length} : ${clip.title}`,
          );

          ctx.fillStyle = "#090B10";
          ctx.fillRect(0, 0, width, height);

          // Zoom punch transition on clip start
          const zoom =
            clip.transition === "zoom" && inClip < 0.35
              ? 1 + 0.16 * (1 - inClip / 0.35)
              : 1;

          const hasValidSec = Boolean(secVideo && secVideo.readyState >= 2);
          ctx.filter = getColorFilterCss(opts.colorPreset);
          if (clip.angle === "secondary" && hasValidSec) {
            drawVideoCover(ctx, secVideo!, 0, 0, width, height, zoom);
          } else if (clip.angle === "split" && hasValidSec) {
            if (opts.aspectRatio === "9:16") {
              drawVideoCover(ctx, mainVideo, 0, 0, width, height / 2, zoom);
              drawVideoCover(ctx, secVideo!, 0, height / 2, width, height / 2, zoom);
              ctx.filter = "none";
              ctx.fillStyle = "#FF4D4D";
              ctx.fillRect(0, height / 2 - 2, width, 4);
            } else {
              drawVideoCover(ctx, mainVideo, 0, 0, width / 2, height, zoom);
              drawVideoCover(ctx, secVideo!, width / 2, 0, width / 2, height, zoom);
              ctx.filter = "none";
              ctx.fillStyle = "#FF4D4D";
              ctx.fillRect(width / 2 - 2, 0, 4, height);
            }
          } else {
            drawVideoCover(ctx, mainVideo, 0, 0, width, height, zoom);
          }
          ctx.filter = "none";

          // Flash blanc transition
          if (clip.transition === "flash" && inClip < 0.22) {
            ctx.fillStyle = `rgba(255,255,255,${(1 - inClip / 0.22) * 0.85})`;
            ctx.fillRect(0, 0, width, height);
          }

          // Burned-in French subtitles
          const activeCue = opts.subtitles.find((s) => absTime >= s.start && absTime <= s.end);
          if (activeCue) {
            drawSubtitleOnCanvas(ctx, width, height, activeCue.text, opts.subtitleSettings);
          }

          if (inClip >= clipDuration || mainVideo.ended) {
            mainVideo.pause();
            secVideo?.pause();
            resClip();
            return;
          }

          window.setTimeout(drawFrame, 33);
        };
        drawFrame();
      });

      elapsedOutput += clipDuration;
    }
  } finally {
    musicPlayer.stop();
    mainVideo.pause();
    secVideo?.pause();
  }

  await new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
    recorder.stop();
  });

  await audioCtx.close();
  opts.onProgress(100, "Export terminé");
  return new Blob(chunks, { type: "video/webm" });
}
