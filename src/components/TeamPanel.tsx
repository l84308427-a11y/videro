import { useCallback, useEffect, useRef, useState } from "react";
import {
  UserPlus,
  Trash2,
  Copy,
  Check,
  ExternalLink,
  Smartphone,
  Monitor,
  Circle,
  Square,
  Download,
  ArrowRight,
  RefreshCw,
  Volume2,
  VolumeX,
  Flag,
} from "lucide-react";
import type { FriendItem, RoomPeerInfo } from "../types/cutia";
import { QrCodeCanvas } from "./QrCodeCanvas";
import { downloadBlob, generateRoomCode } from "../utils/format";
import { RTC_CONFIG, buildWsUrl, type SignalingMessage } from "../utils/signaling";
import { loadPublicUrlOverride, savePublicUrlOverride } from "../utils/storage";

interface TeamPanelProps {
  friends: FriendItem[];
  onAddFriend: (name: string, handle: string, role: string) => void;
  onDeleteFriend: (id: string) => void;
  onUseBackupAsSecondAngle: (url: string, label: string) => void;
}

interface RemoteFeed {
  peerId: string;
  name: string;
  role: "phone-cam" | "friend-screen";
  stream: MediaStream;
  recording: boolean;
  backupBlob?: Blob;
}

interface RoomMarkerEvent {
  id: string;
  label: string;
  timeLabel: string;
}

function RemoteVideoTile({
  feed,
  onToggleRecord,
  onSendToStudio,
}: {
  feed: RemoteFeed;
  onToggleRecord: (peerId: string) => void;
  onSendToStudio: (feed: RemoteFeed) => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [unmuted, setUnmuted] = useState(false);
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = feed.stream;
      void ref.current.play().catch(() => {});
    }
  }, [feed.stream]);

  // Live audio VU meter for remote stream
  useEffect(() => {
    if (feed.stream.getAudioTracks().length === 0) return;
    let ctx: AudioContext | null = null;
    let raf = 0;
    try {
      ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(feed.stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        setLevel(Math.min(1, Math.sqrt(sum / data.length) * 3.8));
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    } catch {
      // Audio meter optional
    }
    return () => {
      cancelAnimationFrame(raf);
      void ctx?.close();
    };
  }, [feed.stream]);

  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0B0D12]">
      <div className="relative aspect-video bg-black">
        <video
          ref={ref}
          playsInline
          autoPlay
          muted={!unmuted}
          className="h-full w-full object-cover"
        />
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-md bg-black/70 px-2 py-1 text-xs text-white backdrop-blur-xs">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span>{feed.name}</span>
        </div>
        <button
          type="button"
          onClick={() => setUnmuted((u) => !u)}
          title={unmuted ? "Couper le son" : "Écouter ce flux"}
          className="absolute right-2.5 bottom-2.5 rounded-md bg-black/70 p-1.5 text-white hover:bg-black/90"
        >
          {unmuted ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 text-zinc-400" />}
        </button>
        {feed.recording && (
          <div className="absolute top-2.5 right-2.5 rounded-md bg-[#FF4D4D] px-2 py-0.5 text-xs font-semibold text-white">
            Secours HD
          </div>
        )}
      </div>

      {/* Live audio strip */}
      <div className="h-1 w-full bg-white/5">
        <div
          className="h-full transition-all duration-75"
          style={{
            width: `${Math.round(level * 100)}%`,
            backgroundColor: level > 0.7 ? "#FF4D4D" : "#34D399",
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 p-3">
        <span className="text-xs text-zinc-400">
          {feed.role === "phone-cam" ? "Caméra téléphone" : "Écran ami"}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleRecord(feed.peerId)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#181C26] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
          >
            {feed.recording ? <Square className="h-3 w-3 fill-current text-[#FF4D4D]" /> : <Circle className="h-3 w-3 text-[#FF4D4D]" />}
            {feed.recording ? "Arrêter secours" : "Enregistrer HD"}
          </button>
          {feed.backupBlob && (
            <>
              <button
                type="button"
                onClick={() => downloadBlob(feed.backupBlob!, `cutia-${feed.role}-${feed.peerId}.webm`)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#181C26] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
              >
                <Download className="h-3 w-3" />
                .webm
              </button>
              <button
                type="button"
                onClick={() => onSendToStudio(feed)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#FF4D4D] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#ff3b3b] whitespace-nowrap"
              >
                2e angle
                <ArrowRight className="h-3 w-3" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function TeamPanel({
  friends,
  onAddFriend,
  onDeleteFriend,
  onUseBackupAsSecondAngle,
}: TeamPanelProps) {
  const [roomId, setRoomId] = useState(() => generateRoomCode());
  const [shareMode, setShareMode] = useState<"phone-cam" | "friend-screen">("phone-cam");
  const [baseUrl, setBaseUrl] = useState(() => window.location.origin);
  const [customUrl, setCustomUrl] = useState(() => loadPublicUrlOverride());
  const [isLocalHost, setIsLocalHost] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  const [friendName, setFriendName] = useState("");
  const [friendHandle, setFriendHandle] = useState("");
  const [friendRole, setFriendRole] = useState("Duo gaming");

  const [roomConnected, setRoomConnected] = useState(false);
  const [peers, setPeers] = useState<RoomPeerInfo[]>([]);
  const [feeds, setFeeds] = useState<RemoteFeed[]>([]);
  const [roomMarkers, setRoomMarkers] = useState<RoomMarkerEvent[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const recordersRef = useRef<Map<string, { rec: MediaRecorder; chunks: Blob[] }>>(new Map());
  const peersRef = useRef<RoomPeerInfo[]>([]);

  useEffect(() => {
    peersRef.current = peers;
  }, [peers]);

  useEffect(() => {
    fetch("/api/config/public-url")
      .then((r) => r.json())
      .then((data: { publicUrl?: string; isLocal?: boolean }) => {
        if (data.publicUrl) setBaseUrl(data.publicUrl);
        if (typeof data.isLocal === "boolean") setIsLocalHost(data.isLocal);
      })
      .catch(() => {});
  }, []);

  const effectiveBaseUrl = (customUrl.trim() || baseUrl).replace(/\/+$/, "");
  const shareLink = `${effectiveBaseUrl}/?mode=${shareMode}&room=${roomId}`;

  const connectRoom = useCallback((targetRoom: string) => {
    wsRef.current?.close();
    pcsRef.current.forEach((pc) => pc.close());
    pcsRef.current.clear();

    const ws = new WebSocket(buildWsUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      setRoomConnected(true);
      ws.send(
        JSON.stringify({ type: "join", roomId: targetRoom, role: "host", name: "Studio PC" }),
      );
    };

    ws.onclose = () => setRoomConnected(false);

    ws.onmessage = async (event) => {
      const msg = JSON.parse(event.data) as SignalingMessage;
      if (msg.type === "room:state" && Array.isArray(msg.peers)) {
        setPeers(msg.peers.filter((p) => p.role !== "host"));
      } else if (msg.type === "room:marker") {
        setRoomMarkers((prev) => [
          {
            id: `rm-${Date.now()}`,
            label: msg.label || "Moment fort distant",
            timeLabel: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
          },
          ...prev.slice(0, 14),
        ]);
      } else if (msg.type === "peer:left" && msg.peerId) {
        pcsRef.current.get(msg.peerId)?.close();
        pcsRef.current.delete(msg.peerId);
        setFeeds((prev) => prev.filter((f) => f.peerId !== msg.peerId));
      } else if (msg.type === "webrtc:offer" && msg.fromId && msg.sdp) {
        const fromId = msg.fromId;
        pcsRef.current.get(fromId)?.close();
        const pc = new RTCPeerConnection(RTC_CONFIG);
        pcsRef.current.set(fromId, pc);

        pc.onicecandidate = (e) => {
          if (e.candidate && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "webrtc:ice", targetId: fromId, candidate: e.candidate }));
          }
        };

        pc.ontrack = (e) => {
          const stream = e.streams[0];
          if (!stream) return;
          setFeeds((prev) => {
            const peerInfo = peersRef.current.find((p) => p.id === fromId);
            const existing = prev.find((f) => f.peerId === fromId);
            if (existing) {
              return prev.map((f) => (f.peerId === fromId ? { ...f, stream } : f));
            }
            return [
              ...prev,
              {
                peerId: fromId,
                name: peerInfo?.name || "Flux distant",
                role: peerInfo?.role === "friend-screen" ? "friend-screen" : "phone-cam",
                stream,
                recording: false,
              },
            ];
          });
        };

        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        ws.send(JSON.stringify({ type: "webrtc:answer", targetId: fromId, sdp: answer }));
      } else if (msg.type === "webrtc:ice" && msg.fromId && msg.candidate) {
        const pc = pcsRef.current.get(msg.fromId);
        if (pc) {
          await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        }
      }
    };
  }, []);

  useEffect(() => {
    connectRoom(roomId);
    return () => {
      wsRef.current?.close();
      pcsRef.current.forEach((pc) => pc.close());
    };
  }, [roomId, connectRoom]);

  const copyLink = async (text = shareLink, id?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      if (id) {
        setCopiedInviteId(id);
        window.setTimeout(() => setCopiedInviteId(null), 1800);
      } else {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      // Ignore
    }
  };

  const toggleFeedRecord = (peerId: string) => {
    const existing = recordersRef.current.get(peerId);
    if (existing) {
      existing.rec.stop();
      recordersRef.current.delete(peerId);
      setFeeds((prev) => prev.map((f) => (f.peerId === peerId ? { ...f, recording: false } : f)));
      return;
    }

    const feed = feeds.find((f) => f.peerId === peerId);
    if (!feed) return;
    const chunks: Blob[] = [];
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
      ? "video/webm;codecs=vp8,opus"
      : "video/webm";
    const rec = new MediaRecorder(feed.stream, { mimeType, videoBitsPerSecond: 3_500_000 });
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: "video/webm" });
      setFeeds((prev) =>
        prev.map((f) => (f.peerId === peerId ? { ...f, recording: false, backupBlob: blob } : f)),
      );
    };
    rec.start(250);
    recordersRef.current.set(peerId, { rec, chunks });
    setFeeds((prev) => prev.map((f) => (f.peerId === peerId ? { ...f, recording: true } : f)));
  };

  const handleAddFriendSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim()) return;
    onAddFriend(friendName.trim(), friendHandle.trim(), friendRole.trim() || "Coéquipier");
    setFriendName("");
    setFriendHandle("");
  };

  return (
    <div className="cutia-enter mx-auto w-full max-w-[1380px] space-y-6 px-4 py-6 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-[440px_1fr]">
        {/* Live Room & QR Code */}
        <section className="rounded-2xl border border-white/10 bg-[#12151D] p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">Salon en direct</h2>
              <p className="mt-1 text-xs text-zinc-400">
                Scannez avec l'appareil photo du téléphone pour ouvrir le flux dans Chrome ou Safari.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRoomId(generateRoomCode())}
              title="Nouveau salon"
              className="rounded-lg border border-white/10 bg-white/5 p-2 text-zinc-300 hover:bg-white/10 hover:text-white"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[#0B0D12] p-1">
            <button
              type="button"
              onClick={() => setShareMode("phone-cam")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                shareMode === "phone-cam" ? "bg-[#1D2230] text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Caméra téléphone
            </button>
            <button
              type="button"
              onClick={() => setShareMode("friend-screen")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                shareMode === "friend-screen" ? "bg-[#1D2230] text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              Écran ami
            </button>
          </div>

          <div className="mt-5 flex flex-col items-center gap-4 rounded-xl bg-[#0B0D12] p-5">
            <QrCodeCanvas value={shareLink} size={188} />
            <div className="text-center">
              <div className="text-xs text-zinc-400">
                Code salon <span className="font-mono font-semibold text-white">{roomId}</span>
                {" · "}
                {roomConnected ? "Prêt" : "Reconnexion…"}
              </div>
              <p className="mt-1 max-w-[300px] break-all font-mono text-[11px] text-zinc-500">
                {shareLink}
              </p>
            </div>
            <div className="flex w-full gap-2">
              <button
                type="button"
                onClick={() => copyLink(shareLink)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#181C26] px-3 py-2.5 text-xs font-semibold text-white hover:bg-white/10 whitespace-nowrap"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Lien copié" : "Copier"}
              </button>
              <a
                href={shareLink}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FF4D4D] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#ff3b3b] whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Ouvrir
              </a>
            </div>
          </div>

          <div className="mt-4 space-y-2 border-t border-white/10 pt-4">
            <label className="block text-xs text-zinc-400">
              URL publique autonome (utilisée dans le QR code)
            </label>
            <input
              type="url"
              value={customUrl}
              onChange={(e) => {
                setCustomUrl(e.target.value);
                savePublicUrlOverride(e.target.value);
              }}
              placeholder={baseUrl}
              className="w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
            />
            {isLocalHost && !customUrl && (
              <p className="text-[11px] text-amber-300">
                Adresse locale détectée : publiez l'app ou saisissez votre URL publique pour ouvrir le salon directement sur téléphone.
              </p>
            )}
          </div>

          <div className="mt-5 overflow-hidden rounded-xl border border-white/10">
            <img
              src="/src/assets/images/phone_cam_setup_1798481812024.jpg"
              alt="Installation caméra téléphone en facecam"
              referrerPolicy="no-referrer"
              className="aspect-[4/3] w-full object-cover"
            />
          </div>
        </section>

        {/* Feeds, Live Markers & Friends */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-white/10 bg-[#12151D] p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-white">Flux connectés en temps réel</h2>
                <p className="mt-1 text-xs text-zinc-400">
                  {peers.length} participant(s) dans le salon {roomId}.
                </p>
              </div>
            </div>

            {feeds.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-white/10 bg-[#0B0D12] p-10 text-center">
                <Smartphone className="mx-auto h-8 w-8 text-zinc-500" />
                <p className="mt-3 text-sm font-medium text-white">En attente d'une caméra ou d'un ami</p>
                <p className="mx-auto mt-1 max-w-md text-xs text-zinc-400">
                  Dès qu'un téléphone ou un écran ami rejoint le salon <span className="font-mono text-zinc-200">{roomId}</span>, son flux vidéo et audio s'affiche ici avec secours HD téléchargeable.
                </p>
              </div>
            ) : (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {feeds.map((feed) => (
                  <RemoteVideoTile
                    key={feed.peerId}
                    feed={feed}
                    onToggleRecord={toggleFeedRecord}
                    onSendToStudio={(f) => {
                      if (f.backupBlob) {
                        onUseBackupAsSecondAngle(URL.createObjectURL(f.backupBlob), f.name);
                      }
                    }}
                  />
                ))}
              </div>
            )}

            {roomMarkers.length > 0 && (
              <div className="mt-4 border-t border-white/10 pt-4">
                <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
                  <Flag className="h-3.5 w-3.5 text-amber-400" />
                  <span>Moments forts signalés en direct</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
                  {roomMarkers.map((m) => (
                    <span key={m.id}>
                      <span className="font-mono text-amber-300">{m.timeLabel}</span> {m.label}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-white/10 bg-[#12151D] p-6">
            <h2 className="text-lg font-semibold text-white">Amis et coéquipiers</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Cliquez sur Inviter pour copier un lien personnalisé avec le prénom pré-rempli.
            </p>

            <form onSubmit={handleAddFriendSubmit} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_150px_auto]">
              <input
                type="text"
                required
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                placeholder="Prénom ou pseudo"
                className="rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
              />
              <input
                type="text"
                value={friendHandle}
                onChange={(e) => setFriendHandle(e.target.value)}
                placeholder="@pseudo (optionnel)"
                className="rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
              />
              <input
                type="text"
                value={friendRole}
                onChange={(e) => setFriendRole(e.target.value)}
                placeholder="Rôle"
                className="rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF4D4D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#ff3b3b] whitespace-nowrap"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Ajouter
              </button>
            </form>

            <div className="mt-5 divide-y divide-white/8">
              {friends.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">
                  Aucun ami ajouté pour l'instant.
                </p>
              ) : (
                friends.map((friend) => {
                  const personalUrl = `${effectiveBaseUrl}/?mode=friend-screen&room=${roomId}&name=${encodeURIComponent(friend.name)}`;
                  return (
                    <div key={friend.id} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-white">{friend.name}</div>
                        <div className="text-xs text-zinc-400">
                          {friend.handle} · {friend.role}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => copyLink(personalUrl, friend.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 whitespace-nowrap"
                        >
                          {copiedInviteId === friend.id ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedInviteId === friend.id ? "Copié" : "Inviter"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteFriend(friend.id)}
                          aria-label={`Supprimer ${friend.name}`}
                          className="rounded-lg p-2 text-zinc-500 hover:bg-red-500/10 hover:text-red-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
