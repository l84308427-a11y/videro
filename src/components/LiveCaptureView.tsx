import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Mic,
  MicOff,
  Monitor,
  SwitchCamera,
  Circle,
  Square,
  Download,
  Flag,
} from "lucide-react";
import { RTC_CONFIG, buildWsUrl, type SignalingMessage } from "../utils/signaling";
import { downloadBlob, formatTime } from "../utils/format";

interface LiveCaptureViewProps {
  mode: "phone-cam" | "friend-screen";
  roomId: string;
}

export function LiveCaptureView({ mode, roomId }: LiveCaptureViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [displayName, setDisplayName] = useState(() => {
    const paramName = new URLSearchParams(window.location.search).get("name");
    if (paramName && paramName.trim()) return paramName.trim().slice(0, 40);
    return mode === "phone-cam" ? "Caméra téléphone" : "Écran ami";
  });
  const [facingMode, setFacingMode] = useState<"user" | "environment">("environment");
  const [quality, setQuality] = useState<"720p" | "1080p">("1080p");
  const [micEnabled, setMicEnabled] = useState(true);
  const [started, setStarted] = useState(false);
  const [connected, setConnected] = useState(false);
  const [hostJoined, setHostJoined] = useState(false);
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [backupBlob, setBackupBlob] = useState<Blob | null>(null);
  const [markerSent, setMarkerSent] = useState(false);

  const stopAll = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    pcsRef.current.forEach((pc) => pc.close());
    pcsRef.current.clear();
    wsRef.current?.close();
    wsRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStarted(false);
    setConnected(false);
    setHostJoined(false);
  }, []);

  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [recording]);

  useEffect(() => {
    return () => stopAll();
  }, [stopAll]);

  const sendOfferToHost = useCallback(async (targetId: string) => {
    const stream = streamRef.current;
    const ws = wsRef.current;
    if (!stream || !ws || ws.readyState !== WebSocket.OPEN) return;

    pcsRef.current.get(targetId)?.close();
    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcsRef.current.set(targetId, pc);

    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.onicecandidate = (e) => {
      if (e.candidate && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "webrtc:ice", targetId, candidate: e.candidate }));
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    ws.send(JSON.stringify({ type: "webrtc:offer", targetId, sdp: offer }));
  }, []);

  const startStream = async (desiredFacing = facingMode) => {
    setError("");
    try {
      let stream: MediaStream;
      if (mode === "phone-cam") {
        const height = quality === "1080p" ? 1080 : 720;
        const width = quality === "1080p" ? 1920 : 1280;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: desiredFacing,
              width: { ideal: width },
              height: { ideal: height },
              frameRate: { ideal: 30 },
            },
            audio: { echoCancellation: true, noiseSuppression: true },
          });
        } catch {
          // Video-only fallback if mic unavailable
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: desiredFacing },
            audio: false,
          });
        }
      } else {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          throw new Error("La capture d'écran n'est pas disponible sur ce navigateur.");
        }
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 30 } },
          audio: true,
        });
        if (micEnabled) {
          try {
            const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
            mic.getAudioTracks().forEach((t) => stream.addTrack(t));
          } catch {
            // Continue with screen stream even without mic
          }
        }
      }

      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => {});
      }

      setStarted(true);

      // Connect signaling WebSocket
      const ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        ws.send(
          JSON.stringify({
            type: "join",
            roomId,
            role: mode,
            name: displayName.trim() || (mode === "phone-cam" ? "Caméra téléphone" : "Écran ami"),
          }),
        );
      };

      ws.onclose = () => {
        setConnected(false);
        setHostJoined(false);
      };

      ws.onmessage = async (event) => {
        const msg = JSON.parse(event.data) as SignalingMessage;
        if (msg.type === "room:state" && Array.isArray(msg.peers)) {
          const host = msg.peers.find((p) => p.role === "host");
          setHostJoined(Boolean(host));
          if (host) {
            await sendOfferToHost(host.id);
          }
        } else if (msg.type === "peer:joined" && msg.peer?.role === "host") {
          setHostJoined(true);
          await sendOfferToHost(msg.peer.id);
        } else if (msg.type === "webrtc:answer" && msg.fromId && msg.sdp) {
          const pc = pcsRef.current.get(msg.fromId);
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          }
        } else if (msg.type === "webrtc:ice" && msg.fromId && msg.candidate) {
          const pc = pcsRef.current.get(msg.fromId);
          if (pc) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
          }
        }
      };
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible d'accéder à la caméra ou à l'écran. Vérifiez les permissions du navigateur.",
      );
    }
  };

  const toggleMic = () => {
    const next = !micEnabled;
    setMicEnabled(next);
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const switchCamera = async () => {
    const next = facingMode === "environment" ? "user" : "environment";
    setFacingMode(next);
    if (started && mode === "phone-cam") {
      await startStream(next);
    }
  };

  const toggleBackupRecord = () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    const stream = streamRef.current;
    if (!stream) return;
    chunksRef.current = [];
    setBackupBlob(null);
    setRecordSeconds(0);
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
      ? "video/webm;codecs=vp8,opus"
      : "video/webm";
    const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_000_000 });
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      setBackupBlob(new Blob(chunksRef.current, { type: "video/webm" }));
    };
    rec.start(250);
    recorderRef.current = rec;
    setRecording(true);
  };

  const sendMarker = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "room:marker",
          label: `Moment fort (${displayName})`,
        }),
      );
      setMarkerSent(true);
      window.setTimeout(() => setMarkerSent(false), 1600);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0D12] text-white">
      {/* Compact top bar */}
      <header className="flex items-center justify-between gap-4 border-b border-white/10 px-4 py-3">
        <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
          Cutia
        </span>
        <div className="flex items-center gap-2 text-xs text-zinc-300">
          <span>{mode === "phone-cam" ? "Caméra téléphone" : "Écran ami"}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-white">{roomId}</span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-4">
        <div className="relative aspect-[9/16] max-h-[62vh] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#12151D] sm:aspect-video">
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className="h-full w-full object-cover"
          />
          {!started && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#12151D]/90 p-6 text-center">
              {mode === "phone-cam" ? (
                <Camera className="h-12 w-12 text-[#FF4D4D]" />
              ) : (
                <Monitor className="h-12 w-12 text-[#FF4D4D]" />
              )}
              <div>
                <h1 className="text-xl font-semibold text-white">
                  {mode === "phone-cam"
                    ? "Connecter votre caméra téléphone"
                    : "Partager votre écran avec le Studio"}
                </h1>
                <p className="mt-1 text-sm text-zinc-400">
                  Salon <span className="font-mono text-white">{roomId}</span> · diffusion directe haute qualité sans compte requis.
                </p>
              </div>
            </div>
          )}
          {started && (
            <div className="absolute top-3 left-3 flex items-center gap-2 rounded-lg bg-black/70 px-2.5 py-1 text-xs backdrop-blur-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  hostJoined ? "bg-emerald-400" : connected ? "bg-amber-400" : "bg-red-400"
                }`}
              />
              <span>
                {hostJoined
                  ? "Connecté au Studio PC"
                  : connected
                    ? "En attente du Studio PC"
                    : "Connexion perdue"}
              </span>
            </div>
          )}
          {recording && (
            <div className="absolute top-3 right-3 rounded-lg bg-[#FF4D4D] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-white">
              REC {formatTime(recordSeconds)}
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {!started ? (
          <div className="space-y-3 rounded-2xl border border-white/10 bg-[#12151D] p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-zinc-400">Nom affiché</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2.5 text-sm text-white focus:border-[#FF4D4D] focus:outline-none"
                />
              </div>
              {mode === "phone-cam" && (
                <div>
                  <label className="block text-xs font-medium text-zinc-400">Qualité vidéo</label>
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as "720p" | "1080p")}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2.5 text-sm text-white focus:border-[#FF4D4D] focus:outline-none"
                  >
                    <option value="1080p">Full HD 1080p</option>
                    <option value="720p">HD 720p</option>
                  </select>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => startStream()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D4D] px-5 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#ff3b3b]"
            >
              {mode === "phone-cam" ? (
                <Camera className="h-4 w-4" />
              ) : (
                <Monitor className="h-4 w-4" />
              )}
              {mode === "phone-cam" ? "Démarrer la caméra" : "Partager mon écran"}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <button
              type="button"
              onClick={toggleMic}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#181C26] px-3 py-2.5 text-xs font-medium text-white hover:bg-white/10"
            >
              {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4 text-red-400" />}
              {micEnabled ? "Micro actif" : "Micro coupé"}
            </button>
            {mode === "phone-cam" && (
              <button
                type="button"
                onClick={switchCamera}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#181C26] px-3 py-2.5 text-xs font-medium text-white hover:bg-white/10"
              >
                <SwitchCamera className="h-4 w-4" />
                Changer caméra
              </button>
            )}
            <button
              type="button"
              onClick={toggleBackupRecord}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-medium text-white ${
                recording ? "bg-[#FF4D4D] hover:bg-[#ff3b3b]" : "border border-white/10 bg-[#181C26] hover:bg-white/10"
              }`}
            >
              {recording ? <Square className="h-4 w-4" /> : <Circle className="h-4 w-4 text-[#FF4D4D]" />}
              {recording ? "Arrêter secours" : "Secours HD"}
            </button>
            <button
              type="button"
              onClick={sendMarker}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#181C26] px-3 py-2.5 text-xs font-medium text-white hover:bg-white/10"
            >
              <Flag className="h-4 w-4 text-amber-400" />
              {markerSent ? "Envoyé !" : "Moment fort"}
            </button>
            <button
              type="button"
              onClick={stopAll}
              className="col-span-2 flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs font-medium text-red-200 hover:bg-red-500/20 sm:col-span-4"
            >
              Quitter le salon
            </button>
          </div>
        )}

        {backupBlob && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
            <span className="text-sm text-emerald-100">
              Enregistrement HD de secours prêt ({(backupBlob.size / (1024 * 1024)).toFixed(1)} Mo).
            </span>
            <button
              type="button"
              onClick={() => downloadBlob(backupBlob, `cutia-${mode}-${roomId}.webm`)}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" />
              Télécharger .webm
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
