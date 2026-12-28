import type { AudioPeak } from "../types/cutia";

export async function extractWaveformAndPeaks(
  source: Blob | File,
  buckets = 120,
): Promise<{ waveform: number[]; peaks: AudioPeak[] }> {
  try {
    const ctx = new AudioContext();
    const buffer = await source.arrayBuffer();
    const decoded = await ctx.decodeAudioData(buffer.slice(0));
    const raw = decoded.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(raw.length / buckets));
    const waveform: number[] = [];

    for (let i = 0; i < buckets; i++) {
      let sum = 0;
      const start = i * blockSize;
      const end = Math.min(raw.length, start + blockSize);
      for (let j = start; j < end; j++) {
        sum += raw[j] * raw[j];
      }
      const rms = Math.sqrt(sum / Math.max(1, end - start));
      waveform.push(Math.min(1, rms * 3.2));
    }

    const avg = waveform.reduce((a, b) => a + b, 0) / Math.max(1, waveform.length);
    const maxVal = Math.max(...waveform, 0.01);
    const peaks: AudioPeak[] = [];
    const duration = decoded.duration || 1;

    waveform.forEach((v, idx) => {
      if (v > avg * 1.4 && v > 0.25) {
        const time = Number(((idx / buckets) * duration).toFixed(2));
        if (!peaks.length || time - peaks[peaks.length - 1].time > 2.2) {
          peaks.push({ time, energy: Number((v / maxVal).toFixed(2)) });
        }
      }
    });

    await ctx.close();
    return { waveform, peaks };
  } catch {
    // Graceful fallback waveform when browser cannot decode container audio track
    const waveform = Array.from({ length: buckets }, (_, i) => {
      const wave = 0.2 + 0.18 * Math.abs(Math.sin(i * 0.23)) + 0.22 * (i % 17 === 0 ? 1 : 0);
      return Number(Math.min(1, wave).toFixed(2));
    });
    return { waveform, peaks: [] };
  }
}

export async function extractKeyframesFromVideo(
  videoUrl: string,
  count = 5,
): Promise<Array<{ mimeType: string; data: string }>> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = "anonymous";
    video.src = videoUrl;

    const frames: Array<{ mimeType: string; data: string }> = [];
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 270;
    const ctx = canvas.getContext("2d");

    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
    };

    const failTimer = window.setTimeout(() => {
      cleanup();
      resolve(frames);
    }, 6000);

    video.onloadedmetadata = async () => {
      const duration = video.duration;
      if (!Number.isFinite(duration) || duration <= 0.2 || !ctx) {
        window.clearTimeout(failTimer);
        cleanup();
        resolve(frames);
        return;
      }

      for (let i = 0; i < count; i++) {
        const targetTime = (duration / (count + 1)) * (i + 1);
        await new Promise<void>((resSeek) => {
          video.onseeked = () => resSeek();
          video.currentTime = Math.min(duration - 0.1, Math.max(0.05, targetTime));
        });
        try {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.62);
          const base64 = dataUrl.split(",")[1];
          if (base64) {
            frames.push({ mimeType: "image/jpeg", data: base64 });
          }
        } catch {
          // Ignore tainted frame
        }
      }

      window.clearTimeout(failTimer);
      cleanup();
      resolve(frames);
    };

    video.onerror = () => {
      window.clearTimeout(failTimer);
      cleanup();
      resolve(frames);
    };
  });
}

/**
 * Generates a real playable .webm demo clip directly in the browser so users
 * can test AI analysis, transitions, subtitles, multi-angle and real WebM export
 * even before recording or importing their own file.
 */
export async function generatePlayableDemoVideo(
  variant: "primary" | "secondary" = "primary",
  durationSeconds = 12,
): Promise<{ blob: Blob; url: string; duration: number; peaks: AudioPeak[] }> {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext("2d")!;

  const stream = canvas.captureStream(24);
  const audioCtx = new AudioContext();
  const dest = audioCtx.createMediaStreamDestination();
  const track = dest.stream.getAudioTracks()[0];
  if (track) stream.addTrack(track);

  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
    ? "video/webm;codecs=vp8,opus"
    : "video/webm";
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  // Schedule rhythmic audio cues mimicking reaction peaks
  const peaks: AudioPeak[] =
    variant === "primary"
      ? [
          { time: 2.4, energy: 0.92 },
          { time: 6.1, energy: 0.85 },
          { time: 9.2, energy: 0.96 },
        ]
      : [
          { time: 3.1, energy: 0.88 },
          { time: 7.4, energy: 0.94 },
        ];

  const startCtxTime = audioCtx.currentTime;
  for (const peak of peaks) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = variant === "primary" ? "triangle" : "sine";
    osc.frequency.setValueAtTime(variant === "primary" ? 440 : 587, startCtxTime + peak.time);
    osc.frequency.exponentialRampToValueAtTime(variant === "primary" ? 880 : 392, startCtxTime + peak.time + 0.35);
    gain.gain.setValueAtTime(0.001, startCtxTime + peak.time);
    gain.gain.linearRampToValueAtTime(0.16, startCtxTime + peak.time + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, startCtxTime + peak.time + 0.45);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(startCtxTime + peak.time);
    osc.stop(startCtxTime + peak.time + 0.5);
  }

  recorder.start(100);
  const startWall = performance.now();

  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = (performance.now() - startWall) / 1000;
      if (elapsed >= durationSeconds) {
        resolve();
        return;
      }

      // Draw crisp cinema gaming / reaction scene
      const nearPeak = peaks.some((p) => Math.abs(elapsed - p.time) < 0.85);
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      if (variant === "primary") {
        grad.addColorStop(0, nearPeak ? "#1D1319" : "#0D121D");
        grad.addColorStop(0.55, "#151E2E");
        grad.addColorStop(1, "#0B0E16");
      } else {
        grad.addColorStop(0, nearPeak ? "#261812" : "#151218");
        grad.addColorStop(1, "#1F1B24");
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Dynamic perspective floor lines
      ctx.strokeStyle = variant === "primary" ? "rgba(255,255,255,0.05)" : "rgba(245,158,11,0.08)";
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + (x - canvas.width / 2) * 0.25, canvas.height);
        ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += 64) {
        const shift = (elapsed * 40) % 64;
        ctx.beginPath();
        ctx.moveTo(0, y + shift);
        ctx.lineTo(canvas.width, y + shift);
        ctx.stroke();
      }

      // Soft ambient spotlight
      const pulseX = variant === "primary"
        ? 180 + (elapsed / durationSeconds) * (canvas.width - 360)
        : canvas.width - 200 - (elapsed / durationSeconds) * (canvas.width - 400);
      const pulseY = 270 + Math.sin(elapsed * 3.1) * (nearPeak ? 82 : 34);
      const glow = ctx.createRadialGradient(pulseX, pulseY, 10, pulseX, pulseY, nearPeak ? 220 : 140);
      glow.addColorStop(0, variant === "primary" ? "rgba(255,77,77,0.38)" : "rgba(245,158,11,0.34)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Crosshair / reaction reticle
      ctx.save();
      ctx.translate(pulseX, pulseY);
      ctx.strokeStyle = variant === "primary" ? (nearPeak ? "#FF5757" : "rgba(255,255,255,0.5)") : (nearPeak ? "#FBBF24" : "rgba(255,255,255,0.5)");
      ctx.lineWidth = nearPeak ? 3.5 : 2;
      ctx.beginPath();
      ctx.arc(0, 0, nearPeak ? 54 : 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-18, 0); ctx.lineTo(-8, 0);
      ctx.moveTo(8, 0); ctx.lineTo(18, 0);
      ctx.moveTo(0, -18); ctx.lineTo(0, -8);
      ctx.moveTo(0, 8); ctx.lineTo(0, 18);
      ctx.stroke();
      ctx.restore();

      // Top HUD bar
      ctx.fillStyle = "rgba(11,13,18,0.68)";
      ctx.fillRect(40, 32, canvas.width - 80, 68);
      ctx.strokeStyle = "rgba(255,255,255,0.1)";
      ctx.strokeRect(40, 32, canvas.width - 80, 68);

      ctx.fillStyle = "#F4F6FA";
      ctx.font = "700 24px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(variant === "primary" ? "Écran principal · Session Live" : "Caméra ami · Angle 2", 62, 74);

      const score = variant === "primary" ? 12 + Math.floor(elapsed * 2.5) : 9 + Math.floor(elapsed * 1.8);
      ctx.fillStyle = nearPeak ? "#FF6B6B" : "rgba(244,246,250,0.75)";
      ctx.font = "600 18px 'JetBrains Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillText(
        `${nearPeak ? (variant === "primary" ? "ACTION CLÉ" : "FOU RIRE") : "EN DIRECT"}  ·  ${score} PTS  ·  ${elapsed.toFixed(1)} s`,
        canvas.width - 62,
        73,
      );
      ctx.textAlign = "left";

      // Animated equalizer waveform along bottom
      for (let i = 0; i < 32; i++) {
        const h = (nearPeak ? 82 : 24) * Math.abs(Math.sin(elapsed * 6.5 + i * 0.52)) + 6;
        ctx.fillStyle =
          i % 4 === 0
            ? variant === "primary"
              ? "#FF4D4D"
              : "#F59E0B"
            : "rgba(255,255,255,0.22)";
        ctx.fillRect(48 + i * 27, canvas.height - 44 - h, 14, h);
      }

      window.setTimeout(tick, 42);
    };
    tick();
  });

  await new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
    recorder.stop();
  });

  await audioCtx.close();
  const blob = new Blob(chunks, { type: "video/webm" });
  return { blob, url: URL.createObjectURL(blob), duration: durationSeconds, peaks };
}
