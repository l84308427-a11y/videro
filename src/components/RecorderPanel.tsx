import { useCallback, useEffect, useRef, useState } from "react";
import {
  Monitor,
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Circle,
  Square,
  Pause,
  Play,
  Flag,
  ExternalLink,
  PictureInPicture2,
  X,
  Download,
  ArrowRight,
  AlertTriangle,
  FlipHorizontal,
} from "lucide-react";
import type { AudioPeak, HighlightMarker, RecordedTake } from "../types/cutia";
import { downloadBlob, formatTime } from "../utils/format";

interface RecorderPanelProps {
  onSendToStudio: (take: RecordedTake) => void;
}

type PipCorner = "bottom-right" | "bottom-left" | "top-right" | "top-left";
type PipShape = "rounded" | "circle" | "square";

export function RecorderPanel({ onSendToStudio }: RecorderPanelProps) {
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const previewChannelRef = useRef<BroadcastChannel | null>(null);
  const pipWindowRef = useRef<Window | null>(null);

  const isInIframe = typeof window !== "undefined" && window.self !== window.top;

  const [useCam, setUseCam] = useState(true);
  const [useMic, setUseMic] = useState(true);
  const [mirrorCam, setMirrorCam] = useState(true);
  const [useCountdown, setUseCountdown] = useState(true);
  const [resolution, setResolution] = useState<"720p" | "1080p">("1080p");
  const [fps, setFps] = useState<30 | 60>(30);
  const [pipCorner, setPipCorner] = useState<PipCorner>("bottom-right");
  const [pipShape, setPipShape] = useState<PipShape>("rounded");
  const [pipScale, setPipScale] = useState(0.24);
  const [peakThreshold, setPeakThreshold] = useState(0.62);

  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState("");
  const [selectedAudioId, setSelectedAudioId] = useState("");

  const [countdown, setCountdown] = useState<number | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [camMuted, setCamMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioHistory, setAudioHistory] = useState<number[]>(() => Array(36).fill(0));
  const [markers, setMarkers] = useState<HighlightMarker[]>([]);
  const [peaks, setPeaks] = useState<AudioPeak[]>([]);
  const [statusNote, setStatusNote] = useState("");
  const [error, setError] = useState("");
  const [showFloatingControl, setShowFloatingControl] = useState(false);
  const [floatingPos, setFloatingPos] = useState({ x: 24, y: 92 });
  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null);

  const [lastTake, setLastTake] = useState<RecordedTake | null>(null);

  const elapsedRef = useRef(0);
  const recordingRef = useRef(false);
  const pausedRef = useRef(false);
  const camMutedRef = useRef(false);
  const mirrorCamRef = useRef(mirrorCam);
  const pipCornerRef = useRef<PipCorner>(pipCorner);
  const pipShapeRef = useRef<PipShape>(pipShape);
  const pipScaleRef = useRef(pipScale);
  const peakThresholdRef = useRef(peakThreshold);
  const markersRef = useRef<HighlightMarker[]>([]);
  const lastPeakTimeRef = useRef(-10);
  const lastPreviewSentRef = useRef(0);
  const lastHistoryTickRef = useRef(0);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    camMutedRef.current = camMuted;
  }, [camMuted]);
  useEffect(() => {
    mirrorCamRef.current = mirrorCam;
  }, [mirrorCam]);
  useEffect(() => {
    pipCornerRef.current = pipCorner;
  }, [pipCorner]);
  useEffect(() => {
    pipShapeRef.current = pipShape;
  }, [pipShape]);
  useEffect(() => {
    pipScaleRef.current = pipScale;
  }, [pipScale]);
  useEffect(() => {
    peakThresholdRef.current = peakThreshold;
  }, [peakThreshold]);
  useEffect(() => {
    markersRef.current = markers;
  }, [markers]);

  // Populate device selectors when available
  useEffect(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        setVideoDevices(list.filter((d) => d.kind === "videoinput"));
        setAudioDevices(list.filter((d) => d.kind === "audioinput"));
      })
      .catch(() => {});
  }, [capturing]);

  const drawCompositeFrame = useCallback(() => {
    const canvas = compositeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#090B10";
    ctx.fillRect(0, 0, w, h);

    const sVid = screenVideoRef.current;
    if (sVid && sVid.readyState >= 2) {
      const vw = sVid.videoWidth || w;
      const vh = sVid.videoHeight || h;
      const scale = Math.min(w / vw, h / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      ctx.drawImage(sVid, (w - dw) / 2, (h - dh) / 2, dw, dh);
    }

    // Facecam PiP overlay with shape & mirror
    const cVid = camVideoRef.current;
    if (cVid && cVid.readyState >= 2 && !camMutedRef.current && camStreamRef.current) {
      const pw = Math.round(w * pipScaleRef.current);
      const ph = pipShapeRef.current === "circle" ? pw : Math.round((pw * 9) / 16);
      const pad = 28;
      let px = w - pw - pad;
      let py = h - ph - pad;
      if (pipCornerRef.current === "bottom-left") {
        px = pad;
        py = h - ph - pad;
      } else if (pipCornerRef.current === "top-right") {
        px = w - pw - pad;
        py = pad;
      } else if (pipCornerRef.current === "top-left") {
        px = pad;
        py = pad;
      }

      ctx.save();
      ctx.beginPath();
      if (pipShapeRef.current === "circle") {
        ctx.arc(px + pw / 2, py + ph / 2, pw / 2, 0, Math.PI * 2);
      } else if (pipShapeRef.current === "rounded") {
        ctx.roundRect(px, py, pw, ph, 16);
      } else {
        ctx.rect(px, py, pw, ph);
      }
      ctx.clip();

      if (mirrorCamRef.current) {
        ctx.translate(px + pw, py);
        ctx.scale(-1, 1);
        ctx.drawImage(cVid, 0, 0, pw, ph);
      } else {
        ctx.drawImage(cVid, px, py, pw, ph);
      }
      ctx.restore();

      ctx.strokeStyle = "rgba(255,255,255,0.32)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      if (pipShapeRef.current === "circle") {
        ctx.arc(px + pw / 2, py + ph / 2, pw / 2, 0, Math.PI * 2);
      } else if (pipShapeRef.current === "rounded") {
        ctx.roundRect(px, py, pw, ph, 16);
      } else {
        ctx.rect(px, py, pw, ph);
      }
      ctx.stroke();
    }

    // Real-time audio RMS & peak detection
    let level = 0;
    const now = performance.now();
    if (analyserRef.current) {
      const data = new Uint8Array(analyserRef.current.fftSize);
      analyserRef.current.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      level = Math.min(1, Math.sqrt(sum / data.length) * 3.8);
      setAudioLevel(level);

      if (now - lastHistoryTickRef.current > 180) {
        lastHistoryTickRef.current = now;
        setAudioHistory((prev) => [...prev.slice(-35), level]);
      }

      if (
        recordingRef.current &&
        !pausedRef.current &&
        level >= peakThresholdRef.current &&
        elapsedRef.current - lastPeakTimeRef.current >= 3.0
      ) {
        lastPeakTimeRef.current = elapsedRef.current;
        const t = Number(elapsedRef.current.toFixed(1));
        setPeaks((prev) => [...prev, { time: t, energy: Number(level.toFixed(2)) }]);
        setMarkers((prev) => [
          ...prev,
          { id: `auto-${Date.now()}`, time: t, label: "Pic audio détecté", source: "audio" },
        ]);
      }
    }

    // Stream preview to second screen tab (~4 fps)
    if (previewChannelRef.current && now - lastPreviewSentRef.current > 240) {
      lastPreviewSentRef.current = now;
      try {
        const thumbCanvas = document.createElement("canvas");
        thumbCanvas.width = 480;
        thumbCanvas.height = 270;
        const tCtx = thumbCanvas.getContext("2d");
        tCtx?.drawImage(canvas, 0, 0, 480, 270);
        previewChannelRef.current.postMessage({
          type: "frame",
          imageDataUrl: thumbCanvas.toDataURL("image/jpeg", 0.58),
          audioLevel: level,
          elapsed: elapsedRef.current,
          recording: recordingRef.current,
          paused: pausedRef.current,
          markers: markersRef.current,
        });
      } catch {
        // Ignore broadcast error
      }
    }
  }, []);

  const startBackgroundLoop = useCallback(() => {
    if (workerRef.current) return;
    const intervalMs = fps === 60 ? 16 : 33;
    const code = `
      let timer = setInterval(() => postMessage('tick'), ${intervalMs});
      onmessage = (e) => { if (e.data === 'stop') { clearInterval(timer); close(); } };
    `;
    const blob = new Blob([code], { type: "application/javascript" });
    const workerUrl = URL.createObjectURL(blob);
    const worker = new Worker(workerUrl);
    let lastClock = performance.now();

    worker.onmessage = () => {
      const now = performance.now();
      const dt = (now - lastClock) / 1000;
      lastClock = now;
      if (recordingRef.current && !pausedRef.current) {
        elapsedRef.current += dt;
        setElapsed(elapsedRef.current);
      }
      drawCompositeFrame();
    };
    workerRef.current = worker;
    URL.revokeObjectURL(workerUrl);
  }, [drawCompositeFrame, fps]);

  const stopBackgroundLoop = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.postMessage("stop");
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  useEffect(() => {
    previewChannelRef.current = new BroadcastChannel("cutia-preview");
    return () => {
      previewChannelRef.current?.close();
      stopBackgroundLoop();
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      void audioCtxRef.current?.close();
    };
  }, [stopBackgroundLoop]);

  const stopEverything = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    stopBackgroundLoop();
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    camStreamRef.current = null;
    micStreamRef.current = null;
    setCapturing(false);
    setRecording(false);
    setPaused(false);
    setShowFloatingControl(false);
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      pipWindowRef.current = null;
    }
  }, [stopBackgroundLoop]);

  const toggleCam = useCallback(() => {
    setCamMuted((prev) => {
      const next = !prev;
      camStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = !next;
      });
      return next;
    });
  }, []);

  const togglePause = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === "recording") {
      rec.pause();
      setPaused(true);
    } else if (rec.state === "paused") {
      rec.resume();
      setPaused(false);
    }
  }, []);

  const addManualMarker = useCallback(() => {
    const t = Number(elapsedRef.current.toFixed(1));
    setMarkers((prev) => [
      ...prev,
      { id: `manual-${Date.now()}`, time: t, label: "Moment fort", source: "manual" },
    ]);
  }, []);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
    setPaused(false);
  }, []);

  // Keyboard shortcut Ctrl+M to mark highlight during recording
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "m") {
        e.preventDefault();
        addManualMarker();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [recording, addManualMarker]);

  const beginRecordingPipeline = async () => {
    setError("");
    setStatusNote("");
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error(
          "La capture d'écran est bloquée dans ce contexte. Utilisez le lien « Ouvrir en plein onglet ».",
        );
      }

      const targetW = resolution === "1080p" ? 1920 : 1280;
      const targetH = resolution === "1080p" ? 1080 : 720;
      if (compositeCanvasRef.current) {
        compositeCanvasRef.current.width = targetW;
        compositeCanvasRef.current.height = targetH;
      }

      let screenStream: MediaStream;
      try {
        screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: { width: { ideal: targetW }, height: { ideal: targetH }, frameRate: { ideal: fps } },
          audio: true,
        });
      } catch (audioErr) {
        if (
          audioErr instanceof Error &&
          (audioErr.name === "NotAllowedError" || audioErr.name === "AbortError")
        ) {
          throw new Error(
            isInIframe
              ? "La capture d'écran a été refusée ou bloquée par l'intégration. Cliquez sur « Ouvrir en plein onglet » ci-dessous."
              : "Partage d'écran annulé par l'utilisateur.",
          );
        }
        screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        setStatusNote("Audio système indisponible : capture vidéo seule démarrée.");
      }
      screenStreamRef.current = screenStream;
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = screenStream;
        void screenVideoRef.current.play().catch(() => {});
      }

      const vTrack = screenStream.getVideoTracks()[0];
      if (vTrack) {
        vTrack.onended = () => stopEverything();
      }

      if (useCam) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: selectedVideoId
              ? { deviceId: { exact: selectedVideoId }, width: { ideal: 640 }, height: { ideal: 360 } }
              : { width: { ideal: 640 }, height: { ideal: 360 } },
            audio: false,
          });
          camStreamRef.current = camStream;
          setCamMuted(false);
          if (camVideoRef.current) {
            camVideoRef.current.srcObject = camStream;
            void camVideoRef.current.play().catch(() => {});
          }
        } catch {
          setStatusNote("Caméra indisponible : la capture continue sans facecam.");
        }
      }

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const dest = audioCtx.createMediaStreamDestination();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyserRef.current = analyser;

      if (screenStream.getAudioTracks().length > 0) {
        const sysSrc = audioCtx.createMediaStreamSource(
          new MediaStream([screenStream.getAudioTracks()[0]]),
        );
        sysSrc.connect(dest);
        sysSrc.connect(analyser);
      }

      if (useMic) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({
            audio: selectedAudioId
              ? { deviceId: { exact: selectedAudioId }, echoCancellation: true, noiseSuppression: true }
              : { echoCancellation: true, noiseSuppression: true },
          });
          micStreamRef.current = micStream;
          const micSrc = audioCtx.createMediaStreamSource(micStream);
          micSrc.connect(dest);
          micSrc.connect(analyser);
        } catch {
          setStatusNote((prev) =>
            prev ? `${prev} Micro indisponible.` : "Micro indisponible : vidéo enregistrée sans blocage.",
          );
        }
      }

      // Optional 3-2-1 countdown before actually starting MediaRecorder
      if (useCountdown) {
        setCapturing(true);
        startBackgroundLoop();
        for (let i = 3; i >= 1; i--) {
          setCountdown(i);
          await new Promise((r) => window.setTimeout(r, 900));
        }
        setCountdown(null);
      }

      const canvas = compositeCanvasRef.current;
      if (canvas) {
        const stream = canvas.captureStream(fps);
        const mixedAudio = dest.stream.getAudioTracks()[0];
        if (mixedAudio) stream.addTrack(mixedAudio);

        chunksRef.current = [];
        elapsedRef.current = 0;
        lastPeakTimeRef.current = -10;
        setElapsed(0);
        setMarkers([]);
        setPeaks([]);
        setLastTake(null);

        const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
          ? "video/webm;codecs=vp9,opus"
          : MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
            ? "video/webm;codecs=vp8,opus"
            : "video/webm";
        const recorder = new MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond: resolution === "1080p" ? 5_000_000 : 3_200_000,
        });
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: "video/webm" });
          if (blob.size > 0) {
            setLastTake({
              url: URL.createObjectURL(blob),
              blob,
              duration: Math.max(1, elapsedRef.current),
              markers: [...markersRef.current],
              peaks: [],
              title: `Capture ${new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`,
            });
          }
        };
        recorder.start(250);
        recorderRef.current = recorder;
      }

      setCapturing(true);
      setRecording(true);
      setPaused(false);
      setShowFloatingControl(true);
      startBackgroundLoop();
    } catch (err) {
      setCountdown(null);
      setCapturing(false);
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de démarrer la capture. Vérifiez les permissions du navigateur.",
      );
    }
  };

  const openFloatingPipSquare = async () => {
    const docPip = (
      window as unknown as {
        documentPictureInPicture?: {
          requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
        };
      }
    ).documentPictureInPicture;

    if (!docPip) {
      setShowFloatingControl(true);
      setStatusNote("Le carré détachable reste affiché dans l'onglet (fenêtre au premier plan non supportée ici).");
      return;
    }

    try {
      const pipWin = await docPip.requestWindow({ width: 252, height: 286 });
      pipWindowRef.current = pipWin;
      pipWin.document.body.style.cssText =
        "margin:0;padding:12px;background:#0B0D12;color:#fff;font-family:system-ui,sans-serif;display:flex;flex-direction:column;gap:8px;box-sizing:border-box;";

      const title = pipWin.document.createElement("div");
      title.textContent = "Cutia · Contrôle";
      title.style.cssText = "font-size:12px;font-weight:700;color:#d4d4d8;";
      pipWin.document.body.appendChild(title);

      const makeBtn = (label: string, bg: string, onClick: () => void) => {
        const b = pipWin.document.createElement("button");
        b.textContent = label;
        b.style.cssText = `width:100%;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:${bg};color:#fff;font-size:12px;font-weight:600;cursor:pointer;text-align:left;`;
        b.onclick = onClick;
        pipWin.document.body.appendChild(b);
        return b;
      };

      makeBtn("Arrêter l'enregistrement", "#FF4D4D", () => stopRecording());
      const camBtn = makeBtn(
        camMutedRef.current ? "Activer la caméra" : "Couper la caméra",
        "#181C26",
        () => {
          toggleCam();
          camBtn.textContent = camMutedRef.current ? "Couper la caméra" : "Activer la caméra";
        },
      );
      const pauseBtn = makeBtn(pausedRef.current ? "Reprendre" : "Pause", "#181C26", () => {
        togglePause();
        pauseBtn.textContent = pausedRef.current ? "Pause" : "Reprendre";
      });
      makeBtn("Marquer un moment fort", "#181C26", () => addManualMarker());
      makeBtn("Quitter", "#12151D", () => {
        stopEverything();
        pipWin.close();
      });

      setShowFloatingControl(false);
    } catch {
      setShowFloatingControl(true);
    }
  };

  const openSecondScreenPreview = () => {
    const url = `${window.location.origin}/?mode=preview-window`;
    window.open(url, "cutia-preview", "noopener,noreferrer,width=1080,height=680");
  };

  const handleDragStart = (e: React.MouseEvent<HTMLDivElement>) => {
    dragOffsetRef.current = { dx: e.clientX - floatingPos.x, dy: e.clientY - floatingPos.y };
    const onMove = (ev: MouseEvent) => {
      if (!dragOffsetRef.current) return;
      setFloatingPos({
        x: Math.max(8, Math.min(window.innerWidth - 230, ev.clientX - dragOffsetRef.current.dx)),
        y: Math.max(64, Math.min(window.innerHeight - 260, ev.clientY - dragOffsetRef.current.dy)),
      });
    };
    const onUp = () => {
      dragOffsetRef.current = null;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <div className="cutia-enter mx-auto w-full max-w-[1380px] space-y-6 px-4 py-6 sm:px-6">
      <video ref={screenVideoRef} muted playsInline className="hidden" />
      <video ref={camVideoRef} muted playsInline className="hidden" />

      {isInIframe && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Cette fenêtre est intégrée dans un cadre. Si la capture d'écran est bloquée, ouvrez Cutia en plein onglet.
            </span>
          </div>
          <a
            href={window.location.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0B0D12] hover:bg-amber-400 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Ouvrir en plein onglet
          </a>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#12151D]">
            <canvas
              ref={compositeCanvasRef}
              width={1280}
              height={720}
              className="block aspect-video w-full object-contain"
            />
            {countdown !== null && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-xs">
                <span className="font-display text-8xl font-bold tabular-nums text-white">
                  {countdown}
                </span>
              </div>
            )}
            {!capturing && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0D12]/80 p-8 text-center">
                <Monitor className="h-10 w-10 text-[#FF4D4D]" />
                <h2 className="mt-4 text-xl font-semibold text-white">
                  Enregistrement écran, jeu et caméra sans coupure
                </h2>
                <p className="mt-2 max-w-md text-sm text-zinc-400">
                  Capture continue en arrière-plan, facecam personnalisable et détection automatique des rires, cris et actions même quand vous changez d'onglet.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={beginRecordingPipeline}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#FF4D4D] px-5 py-3 text-sm font-semibold text-white hover:bg-[#ff3b3b] whitespace-nowrap"
                  >
                    <Circle className="h-4 w-4 fill-current" />
                    Démarrer la capture
                  </button>
                  <button
                    type="button"
                    onClick={openSecondScreenPreview}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-white hover:bg-white/10 whitespace-nowrap"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Retour double écran
                  </button>
                </div>
              </div>
            )}
            {capturing && countdown === null && (
              <div className="absolute top-3 left-3 flex items-center gap-2 rounded-lg bg-black/75 px-3 py-1.5 text-xs backdrop-blur-xs">
                <span
                  className={`h-2 w-2 rounded-full ${
                    recording && !paused ? "bg-[#FF4D4D]" : "bg-amber-400"
                  }`}
                />
                <span className="font-mono tabular-nums text-white">{formatTime(elapsed)}</span>
                <span className="text-zinc-300">
                  {paused ? "· En pause" : recording ? `· ${resolution} ${fps} fps` : "· Arrêté"}
                </span>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}
          {statusNote && (
            <div className="rounded-xl border border-white/10 bg-[#12151D] px-4 py-2.5 text-xs text-zinc-300">
              {statusNote}
            </div>
          )}

          {capturing && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-white/10 bg-[#12151D] p-3">
              {recording ? (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FF4D4D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#ff3b3b] whitespace-nowrap"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Arrêter l'enregistrement
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopEverything}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
                >
                  <X className="h-3.5 w-3.5" />
                  Quitter la capture
                </button>
              )}
              <button
                type="button"
                onClick={togglePause}
                disabled={!recording}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#181C26] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-40 whitespace-nowrap"
              >
                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {paused ? "Reprendre" : "Pause"}
              </button>
              <button
                type="button"
                onClick={toggleCam}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#181C26] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
              >
                {camMuted ? <CameraOff className="h-3.5 w-3.5 text-red-400" /> : <Camera className="h-3.5 w-3.5" />}
                {camMuted ? "Activer la caméra" : "Couper la caméra"}
              </button>
              <button
                type="button"
                onClick={addManualMarker}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#181C26] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
              >
                <Flag className="h-3.5 w-3.5 text-amber-400" />
                Moment fort (Ctrl+M)
              </button>
              <button
                type="button"
                onClick={openFloatingPipSquare}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#181C26] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 whitespace-nowrap"
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
                Carré flottant
              </button>
              <button
                type="button"
                onClick={openSecondScreenPreview}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#181C26] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                2e écran
              </button>
            </div>
          )}

          {lastTake && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div>
                <h3 className="text-sm font-semibold text-white">Prise enregistrée avec succès</h3>
                <p className="mt-0.5 text-xs text-emerald-100/80">
                  Durée {formatTime(lastTake.duration)} · {lastTake.markers.length} moment(s) fort(s) · {(lastTake.blob.size / (1024 * 1024)).toFixed(1)} Mo
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadBlob(lastTake.blob, `cutia-capture-${Date.now()}.webm`)}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-black/30 px-3.5 py-2 text-xs font-medium text-white hover:bg-black/50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Télécharger .webm
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSendToStudio({
                      ...lastTake,
                      peaks: peaks.length > 0 ? peaks : lastTake.peaks,
                    })
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FF4D4D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#ff3b3b] whitespace-nowrap"
                >
                  Envoyer dans le Studio
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Settings & Live Audio Sparkline */}
        <aside className="space-y-4">
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#12151D] p-5">
            <h3 className="text-sm font-semibold text-white">Paramètres de capture</h3>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-zinc-400">Résolution</label>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as "720p" | "1080p")}
                  disabled={capturing}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="1080p">Full HD 1080p</option>
                  <option value="720p">HD 720p</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400">Fluidité</label>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value) as 30 | 60)}
                  disabled={capturing}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value={30}>30 ips</option>
                  <option value={60}>60 ips</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-zinc-300">Décompte 3 s avant capture</span>
              <button
                type="button"
                onClick={() => setUseCountdown((v) => !v)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                  useCountdown ? "bg-[#FF4D4D]/20 text-[#FF8A8A]" : "bg-white/5 text-zinc-400"
                }`}
              >
                {useCountdown ? "Activé" : "Désactivé"}
              </button>
            </div>

            <div className="space-y-2.5 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-300">Caméra visage</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMirrorCam((m) => !m)}
                    title="Effet miroir"
                    className={`rounded-lg p-1.5 ${
                      mirrorCam ? "bg-white/15 text-white" : "bg-white/5 text-zinc-400"
                    }`}
                  >
                    <FlipHorizontal className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseCam((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                      useCam ? "bg-[#FF4D4D]/20 text-[#FF8A8A]" : "bg-white/5 text-zinc-400"
                    }`}
                  >
                    {useCam ? <Camera className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
                    {useCam ? "Active" : "Coupée"}
                  </button>
                </div>
              </div>

              {videoDevices.length > 1 && (
                <select
                  value={selectedVideoId}
                  onChange={(e) => setSelectedVideoId(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0B0D12] px-2.5 py-1.5 text-xs text-zinc-200"
                >
                  <option value="">Caméra par défaut</option>
                  {videoDevices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Caméra ${i + 1}`}
                    </option>
                  ))}
                </select>
              )}

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={pipCorner}
                  onChange={(e) => setPipCorner(e.target.value as PipCorner)}
                  className="rounded-lg border border-white/10 bg-[#0B0D12] px-2 py-1.5 text-xs text-white"
                >
                  <option value="bottom-right">Bas droite</option>
                  <option value="bottom-left">Bas gauche</option>
                  <option value="top-right">Haut droite</option>
                  <option value="top-left">Haut gauche</option>
                </select>
                <select
                  value={pipShape}
                  onChange={(e) => setPipShape(e.target.value as PipShape)}
                  className="rounded-lg border border-white/10 bg-[#0B0D12] px-2 py-1.5 text-xs text-white"
                >
                  <option value="rounded">Arrondi</option>
                  <option value="circle">Cercle</option>
                  <option value="square">Rectangle</option>
                </select>
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Taille facecam</span>
                  <span className="font-mono tabular-nums text-white">{Math.round(pipScale * 100)} %</span>
                </div>
                <input
                  type="range"
                  min={0.14}
                  max={0.36}
                  step={0.02}
                  value={pipScale}
                  onChange={(e) => setPipScale(Number(e.target.value))}
                  className="mt-2 w-full"
                />
              </div>
            </div>

            <div className="space-y-2.5 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-300">Microphone</span>
                <button
                  type="button"
                  onClick={() => setUseMic((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                    useMic ? "bg-[#FF4D4D]/20 text-[#FF8A8A]" : "bg-white/5 text-zinc-400"
                  }`}
                >
                  {useMic ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                  {useMic ? "Activé" : "Coupé"}
                </button>
              </div>

              {audioDevices.length > 1 && (
                <select
                  value={selectedAudioId}
                  onChange={(e) => setSelectedAudioId(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0B0D12] px-2.5 py-1.5 text-xs text-zinc-200"
                >
                  <option value="">Micro par défaut</option>
                  {audioDevices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Micro ${i + 1}`}
                    </option>
                  ))}
                </select>
              )}

              {/* Live audio history sparkline with threshold line */}
              <div className="relative flex h-16 items-end gap-[2px] overflow-hidden rounded-lg border border-white/10 bg-[#0B0D12] p-1.5">
                {audioHistory.map((v, i) => (
                  <div
                    key={i}
                    className="flex-1 rounded-t-sm transition-all duration-75"
                    style={{
                      height: `${Math.max(4, Math.round(v * 100))}%`,
                      backgroundColor: v >= peakThreshold ? "#FF4D4D" : "#34D399",
                    }}
                  />
                ))}
                <div
                  style={{ bottom: `${Math.round(peakThreshold * 100)}%` }}
                  className="pointer-events-none absolute inset-x-0 border-t border-dashed border-amber-400/80"
                />
              </div>

              <div className="flex justify-between text-[11px] text-zinc-400">
                <span>Seuil détection ({Math.round(audioLevel * 100)} % actuel)</span>
                <span className="font-mono tabular-nums text-white">{Math.round(peakThreshold * 100)} %</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={0.95}
                step={0.05}
                value={peakThreshold}
                onChange={(e) => setPeakThreshold(Number(e.target.value))}
                className="w-full"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#12151D] p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Moments forts</h3>
              <span className="font-mono text-xs tabular-nums text-zinc-400">{markers.length}</span>
            </div>
            <div className="mt-3 max-h-48 space-y-2 overflow-y-auto pr-1">
              {markers.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Les pics dépassant la ligne jaune et vos marqueurs manuels apparaîtront ici.
                </p>
              ) : (
                markers.slice(-12).map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 border-b border-white/5 pb-2 text-xs last:border-b-0"
                  >
                    <span className="truncate text-zinc-200">{m.label}</span>
                    <span className="font-mono tabular-nums text-zinc-400">{formatTime(m.time)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>

      {showFloatingControl && capturing && (
        <div
          style={{ left: floatingPos.x, top: floatingPos.y }}
          className="fixed z-40 w-56 rounded-2xl border border-white/15 bg-[#0B0D12]/95 p-3 shadow-2xl backdrop-blur-md"
        >
          <div
            onMouseDown={handleDragStart}
            className="mb-2.5 flex cursor-move items-center justify-between border-b border-white/10 pb-2 text-xs font-semibold text-zinc-300 select-none"
          >
            <span>Contrôle Cutia</span>
            <span className="font-mono tabular-nums text-white">{formatTime(elapsed)}</span>
          </div>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={stopRecording}
              className="flex w-full items-center gap-2 rounded-lg bg-[#FF4D4D] px-3 py-2 text-left text-xs font-semibold text-white hover:bg-[#ff3b3b]"
            >
              <Square className="h-3.5 w-3.5 fill-current shrink-0" />
              Arrêter l'enregistrement
            </button>
            <button
              type="button"
              onClick={toggleCam}
              className="flex w-full items-center gap-2 rounded-lg bg-[#181C26] px-3 py-2 text-left text-xs font-medium text-white hover:bg-white/10"
            >
              {camMuted ? <CameraOff className="h-3.5 w-3.5 text-red-400 shrink-0" /> : <Camera className="h-3.5 w-3.5 shrink-0" />}
              {camMuted ? "Activer la caméra" : "Couper la caméra"}
            </button>
            <button
              type="button"
              onClick={togglePause}
              className="flex w-full items-center gap-2 rounded-lg bg-[#181C26] px-3 py-2 text-left text-xs font-medium text-white hover:bg-white/10"
            >
              {paused ? <Play className="h-3.5 w-3.5 shrink-0" /> : <Pause className="h-3.5 w-3.5 shrink-0" />}
              {paused ? "Reprendre" : "Pause"}
            </button>
            <button
              type="button"
              onClick={addManualMarker}
              className="flex w-full items-center gap-2 rounded-lg bg-[#181C26] px-3 py-2 text-left text-xs font-medium text-white hover:bg-white/10"
            >
              <Flag className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              Marquer un moment fort
            </button>
            <button
              type="button"
              onClick={stopEverything}
              className="flex w-full items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-left text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5 shrink-0" />
              Quitter
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
