import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  Scissors,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Upload,
  Wand2,
  Subtitles,
  Music,
  SlidersHorizontal,
  Download,
  Save,
  Volume2,
  VolumeX,
  Plus,
  Users,
  Video,
  Flag,
  Undo2,
  Redo2,
  Columns2,
  X,
  ArrowLeftRight,
} from "lucide-react";
import type {
  AspectRatio,
  AudioPeak,
  CameraAngle,
  ColorPreset,
  EditingStyle,
  HighlightMarker,
  MusicMoodId,
  MusicSettings,
  SubtitleCue,
  SubtitleSettings,
  SubtitleStyle,
  TimelineClip,
  TransitionType,
} from "../types/cutia";
import { buildSrtContent, downloadTextFile, formatTime, formatTimePrecise } from "../utils/format";
import { MUSIC_MOODS, CutiaMusicPlayer } from "../utils/musicEngine";
import { getColorFilterCss } from "../utils/exportRenderer";
import { extractKeyframesFromVideo, generatePlayableDemoVideo } from "../utils/videoAnalysis";

interface StudioPanelProps {
  projectTitle: string;
  onChangeTitle: (title: string) => void;
  aspectRatio: AspectRatio;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  editingStyle: EditingStyle;
  onChangeEditingStyle: (style: EditingStyle) => void;
  instructions: string;
  onChangeInstructions: (val: string) => void;
  colorPreset: ColorPreset;
  onChangeColorPreset: (preset: ColorPreset) => void;
  primaryUrl: string | null;
  secondaryUrl: string | null;
  secondaryLabel: string;
  duration: number;
  waveform: number[];
  peaks: AudioPeak[];
  markers: HighlightMarker[];
  clips: TimelineClip[];
  subtitles: SubtitleCue[];
  subtitleSettings: SubtitleSettings;
  musicSettings: MusicSettings;
  customAudioBuffer: AudioBuffer | null;
  unsavedChanges: boolean;
  onImportPrimary: (file: File) => void;
  onImportSecondary: (file: File) => void;
  onClearSecondary: () => void;
  onSwapAngles: () => void;
  onImportAudio: (file: File) => void;
  onLoadDemoSession: (
    primary: { blob: Blob; url: string; duration: number; peaks: AudioPeak[] },
    secondary: { blob: Blob; url: string; duration: number; peaks: AudioPeak[] },
  ) => void;
  onSetClips: (clips: TimelineClip[]) => void;
  onSetSubtitles: (subs: SubtitleCue[]) => void;
  onAddMarker: (marker: HighlightMarker) => void;
  onChangeSubtitleSettings: (s: SubtitleSettings) => void;
  onChangeMusicSettings: (m: MusicSettings) => void;
  onSaveProject: () => void;
  onGoToRecorder: () => void;
  onTriggerExport: () => void;
  exportProgress: { active: boolean; percent: number; label: string };
}

type InspectorTab = "ai" | "subtitles" | "music" | "clip";

const STYLE_OPTIONS: Array<{ id: EditingStyle; label: string; desc: string }> = [
  { id: "drole", label: "Drôle", desc: "Rires et réactions" },
  { id: "action", label: "Action", desc: "Cuts nerveux" },
  { id: "dynamique", label: "Dynamique", desc: "Rythme TikTok" },
  { id: "equilibre", label: "Équilibré", desc: "Format YouTube" },
];

const SUBTITLE_STYLES: Array<{ id: SubtitleStyle; label: string }> = [
  { id: "tiktok", label: "TikTok Impact" },
  { id: "youtube", label: "YouTube Classic" },
  { id: "neon", label: "Gaming Néon" },
  { id: "minimal", label: "Minimaliste" },
];

const COLOR_PRESETS: Array<{ id: ColorPreset; label: string }> = [
  { id: "naturel", label: "Naturel" },
  { id: "cinema", label: "Cinéma" },
  { id: "vibrant", label: "Vibrant" },
  { id: "contraste", label: "Contraste" },
];

const TRANSITION_LABELS: Record<TransitionType, string> = {
  cut: "Cut sec",
  zoom: "Zoom punch",
  flash: "Flash blanc",
};

const ANGLE_LABELS: Record<CameraAngle, string> = {
  main: "Écran principal",
  secondary: "2e écran / Ami",
  split: "Double écran 50/50",
};

export function StudioPanel({
  projectTitle,
  onChangeTitle,
  aspectRatio,
  onChangeAspectRatio,
  editingStyle,
  onChangeEditingStyle,
  instructions,
  onChangeInstructions,
  colorPreset,
  onChangeColorPreset,
  primaryUrl,
  secondaryUrl,
  secondaryLabel,
  duration,
  waveform,
  peaks,
  markers,
  clips,
  subtitles,
  subtitleSettings,
  musicSettings,
  customAudioBuffer,
  unsavedChanges,
  onImportPrimary,
  onImportSecondary,
  onClearSecondary,
  onSwapAngles,
  onImportAudio,
  onLoadDemoSession,
  onSetClips,
  onSetSubtitles,
  onAddMarker,
  onChangeSubtitleSettings,
  onChangeMusicSettings,
  onSaveProject,
  onGoToRecorder,
  onTriggerExport,
  exportProgress,
}: StudioPanelProps) {
  const mainVideoRef = useRef<HTMLVideoElement | null>(null);
  const secVideoRef = useRef<HTMLVideoElement | null>(null);
  const timelineTrackRef = useRef<HTMLDivElement | null>(null);
  const musicPlayerRef = useRef<CutiaMusicPlayer | null>(null);

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("ai");
  const [previewMode, setPreviewMode] = useState<"final" | "raw">("final");
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [activeClipIndex, setActiveClipIndex] = useState(0);
  const [flashActive, setFlashActive] = useState(false);
  const [zoomActive, setZoomActive] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Undo / Redo history for clips
  const [pastClips, setPastClips] = useState<TimelineClip[][]>([]);
  const [futureClips, setFutureClips] = useState<TimelineClip[][]>([]);

  const commitClips = useCallback(
    (next: TimelineClip[]) => {
      setPastClips((p) => [...p.slice(-19), clips]);
      setFutureClips([]);
      onSetClips(next);
    },
    [clips, onSetClips],
  );

  const handleUndo = useCallback(() => {
    if (pastClips.length === 0) return;
    const prev = pastClips[pastClips.length - 1];
    setPastClips((p) => p.slice(0, -1));
    setFutureClips((f) => [clips, ...f.slice(0, 19)]);
    onSetClips(prev);
  }, [pastClips, clips, onSetClips]);

  const handleRedo = useCallback(() => {
    if (futureClips.length === 0) return;
    const next = futureClips[0];
    setFutureClips((f) => f.slice(1));
    setPastClips((p) => [...p.slice(-19), clips]);
    onSetClips(next);
  }, [futureClips, clips, onSetClips]);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiSummary, setAiSummary] = useState("");
  const [aiError, setAiError] = useState("");

  const [subLoading, setSubLoading] = useState(false);
  const [subHint, setSubHint] = useState("");
  const [subError, setSubError] = useState("");

  const [musicPreviewing, setMusicPreviewing] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  useEffect(() => {
    const player = new CutiaMusicPlayer();
    musicPlayerRef.current = player;
    return () => player.stop();
  }, []);

  useEffect(() => {
    musicPlayerRef.current?.setCustomAudioBuffer(customAudioBuffer);
  }, [customAudioBuffer]);

  useEffect(() => {
    musicPlayerRef.current?.updateParams(
      musicSettings.mood,
      musicSettings.bpm,
      musicSettings.musicVolume,
    );
  }, [musicSettings]);

  useEffect(() => {
    if (mainVideoRef.current) {
      mainVideoRef.current.volume = Math.max(0, Math.min(1, musicSettings.originalVolume));
    }
  }, [musicSettings.originalVolume]);

  useEffect(() => {
    if (clips.length > 0 && !clips.some((c) => c.id === selectedClipId)) {
      setSelectedClipId(clips[0].id);
    }
  }, [clips, selectedClipId]);

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) || null,
    [clips, selectedClipId],
  );

  const activeClip = useMemo(() => {
    if (previewMode === "raw" || clips.length === 0) return null;
    const exact = clips.find((c) => currentTime >= c.start && currentTime <= c.end);
    return exact || clips[activeClipIndex] || clips[0];
  }, [previewMode, clips, currentTime, activeClipIndex]);

  const activeAngle: CameraAngle =
    previewMode === "final" && activeClip && secondaryUrl ? activeClip.angle : "main";

  const activeSubtitle = useMemo(() => {
    if (!subtitleSettings.enabled) return null;
    return subtitles.find((s) => currentTime >= s.start && currentTime <= s.end) || null;
  }, [subtitles, subtitleSettings.enabled, currentTime]);

  const filterCss = useMemo(() => getColorFilterCss(colorPreset), [colorPreset]);

  const triggerTransitionEffect = useCallback((transition: TransitionType) => {
    if (transition === "flash") {
      setFlashActive(true);
      window.setTimeout(() => setFlashActive(false), 210);
    } else if (transition === "zoom") {
      setZoomActive(true);
      window.setTimeout(() => setZoomActive(false), 320);
    }
  }, []);

  useEffect(() => {
    const v = mainVideoRef.current;
    if (!v) return;

    const handleTimeUpdate = () => {
      const t = v.currentTime;
      setCurrentTime(t);

      const sv = secVideoRef.current;
      if (sv && secondaryUrl && Number.isFinite(sv.duration) && sv.duration > 0) {
        const targetSec = t % sv.duration;
        if (Math.abs(sv.currentTime - targetSec) > 0.35) {
          sv.currentTime = targetSec;
        }
      }

      if (previewMode === "final" && clips.length > 0 && playing) {
        const cur = clips[activeClipIndex];
        if (!cur) return;
        if (t >= cur.end - 0.04) {
          const nextIdx = activeClipIndex + 1;
          if (nextIdx < clips.length) {
            setActiveClipIndex(nextIdx);
            v.currentTime = clips[nextIdx].start;
            triggerTransitionEffect(clips[nextIdx].transition);
          } else {
            v.pause();
            secVideoRef.current?.pause();
            musicPlayerRef.current?.stop();
            setMusicPreviewing(false);
            setPlaying(false);
            setActiveClipIndex(0);
            v.currentTime = clips[0].start;
          }
        }
      }
    };

    v.addEventListener("timeupdate", handleTimeUpdate);
    return () => v.removeEventListener("timeupdate", handleTimeUpdate);
  }, [previewMode, clips, activeClipIndex, playing, secondaryUrl, triggerTransitionEffect]);

  const togglePlay = useCallback(async () => {
    const v = mainVideoRef.current;
    if (!v || !primaryUrl) return;

    if (playing) {
      v.pause();
      secVideoRef.current?.pause();
      if (!musicPreviewing) musicPlayerRef.current?.stop();
      setPlaying(false);
      return;
    }

    if (previewMode === "final" && clips.length > 0) {
      const curIdx = clips.findIndex((c) => v.currentTime >= c.start && v.currentTime < c.end - 0.1);
      const startIdx = curIdx >= 0 ? curIdx : 0;
      setActiveClipIndex(startIdx);
      if (curIdx < 0) {
        v.currentTime = clips[startIdx].start;
        triggerTransitionEffect(clips[startIdx].transition);
      }
    }

    v.muted = muted;
    await v.play().catch(() => {});
    if (secVideoRef.current && secondaryUrl) {
      void secVideoRef.current.play().catch(() => {});
    }
    if (musicSettings.mood !== "none" && !musicPreviewing) {
      musicPlayerRef.current?.start(
        musicSettings.mood,
        musicSettings.bpm,
        musicSettings.musicVolume,
      );
    }
    setPlaying(true);
  }, [
    primaryUrl,
    playing,
    musicPreviewing,
    previewMode,
    clips,
    muted,
    secondaryUrl,
    musicSettings,
    triggerTransitionEffect,
  ]);

  const seekTo = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(duration || 0, time));
      setCurrentTime(clamped);
      if (mainVideoRef.current) mainVideoRef.current.currentTime = clamped;
      if (
        secVideoRef.current &&
        Number.isFinite(secVideoRef.current.duration) &&
        secVideoRef.current.duration > 0
      ) {
        secVideoRef.current.currentTime = clamped % secVideoRef.current.duration;
      }
      const idx = clips.findIndex((c) => clamped >= c.start && clamped <= c.end);
      if (idx >= 0) {
        setActiveClipIndex(idx);
        setSelectedClipId(clips[idx].id);
      }
    },
    [duration, clips],
  );

  const handleSplitAtPlayhead = useCallback(() => {
    const idx = clips.findIndex((c) => currentTime > c.start + 0.5 && currentTime < c.end - 0.5);
    if (idx < 0) return;
    const target = clips[idx];
    const left: TimelineClip = { ...target, end: Number(currentTime.toFixed(2)) };
    const right: TimelineClip = {
      ...target,
      id: `clip-${Date.now()}`,
      title: `${target.title} (suite)`,
      start: Number(currentTime.toFixed(2)),
    };
    const next = [...clips];
    next.splice(idx, 1, left, right);
    commitClips(next);
    setSelectedClipId(right.id);
  }, [clips, currentTime, commitClips]);

  const deleteClip = useCallback(
    (id: string) => {
      const next = clips.filter((c) => c.id !== id);
      commitClips(next);
      setSelectedClipId(next[0]?.id || null);
    },
    [clips, commitClips],
  );

  const addMarkerAtPlayhead = useCallback(() => {
    onAddMarker({
      id: `manual-${Date.now()}`,
      time: Number(currentTime.toFixed(2)),
      label: "Marqueur studio",
      source: "manual",
    });
  }, [currentTime, onAddMarker]);

  // Pro studio keyboard shortcuts
  useEffect(() => {
    if (!primaryUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        onSaveProject();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        void togglePlay();
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        addMarkerAtPlayhead();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekTo(currentTime - 1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekTo(currentTime + 1);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedClipId) {
        deleteClip(selectedClipId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    primaryUrl,
    togglePlay,
    handleSplitAtPlayhead,
    addMarkerAtPlayhead,
    seekTo,
    currentTime,
    selectedClipId,
    deleteClip,
    onSaveProject,
    handleUndo,
    handleRedo,
  ]);

  const handleDropFile = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.type.startsWith("audio/")) {
      onImportAudio(file);
    } else if (file.type.startsWith("video/")) {
      if (!primaryUrl) onImportPrimary(file);
      else onImportSecondary(file);
    }
  };

  const handleLoadDemo = async () => {
    setDemoLoading(true);
    try {
      const primary = await generatePlayableDemoVideo("primary", 12);
      const secondary = await generatePlayableDemoVideo("secondary", 12);
      onLoadDemoSession(primary, secondary);
    } finally {
      setDemoLoading(false);
    }
  };

  const handleAnalyzeWithAI = async () => {
    if (!primaryUrl || duration <= 0.5) return;
    setAiError("");
    setAiLoading(true);
    try {
      const frames = await extractKeyframesFromVideo(primaryUrl, 5);
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          duration,
          style: editingStyle,
          instructions,
          hasSecondAngle: Boolean(secondaryUrl),
          peaks,
          markers,
          frames,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || "Erreur lors de l'analyse IA.");
        return;
      }
      if (Array.isArray(data.clips) && data.clips.length > 0) {
        commitClips(data.clips);
        setSelectedClipId(data.clips[0].id);
        setActiveClipIndex(0);
        setPreviewMode("final");
        setAiSummary(data.summary || "Montage automatique prêt.");
      } else {
        setAiError("Aucun moment fort détecté. Ajustez les consignes et réessayez.");
      }
    } catch {
      setAiError("Impossible de contacter le service d'analyse IA.");
    } finally {
      setAiLoading(false);
    }
  };

  // Instant peak-based dead-air trimmer (works offline & fast!)
  const handleInstantPeakCut = () => {
    if (duration <= 1) return;
    const sources = peaks.length > 0 ? peaks.map((p) => p.time) : markers.map((m) => m.time);
    const times = sources.length > 0 ? [...new Set(sources)].sort((a, b) => a - b) : [duration * 0.2, duration * 0.55, duration * 0.85];

    const built: TimelineClip[] = times.slice(0, 6).map((t, idx) => {
      const start = Math.max(0, Number((t - 1.6).toFixed(2)));
      const end = Math.min(duration, Number((t + 2.0).toFixed(2)));
      const angle: CameraAngle = !secondaryUrl
        ? "main"
        : idx % 3 === 1
          ? "split"
          : idx % 3 === 2
            ? "secondary"
            : "main";
      return {
        id: `auto-peak-${Date.now()}-${idx}`,
        title: `Moment fort ${idx + 1}`,
        reason: "Découpe rapide sur pic audio",
        start,
        end: Math.max(start + 1.2, end),
        transition: idx === 0 ? "zoom" : idx % 2 === 0 ? "cut" : "flash",
        angle,
      };
    });

    commitClips(built);
    setSelectedClipId(built[0].id);
    setActiveClipIndex(0);
    setPreviewMode("final");
    setAiSummary("Temps morts supprimés instantanément à partir de l'énergie audio.");
  };

  // 1-click Auto multi-angle director across existing clips
  const handleAutoMultiAngle = () => {
    if (!secondaryUrl || clips.length === 0) return;
    const sequence: CameraAngle[] = ["main", "split", "secondary"];
    const next = clips.map((c, idx) => ({
      ...c,
      angle: sequence[idx % sequence.length],
    }));
    commitClips(next);
    setAiSummary("Alternance multi-angles appliquée automatiquement sur tous les clips.");
  };

  const handleGenerateSubtitles = async () => {
    if (!primaryUrl || duration <= 0.5) return;
    setSubError("");
    setSubLoading(true);
    try {
      const frames = await extractKeyframesFromVideo(primaryUrl, 4);
      const res = await fetch("/api/ai/subtitles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          duration,
          style: editingStyle,
          clips,
          transcriptHint: subHint,
          frames,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubError(data.error || "Impossible de générer les sous-titres.");
        return;
      }
      if (Array.isArray(data.subtitles)) {
        onSetSubtitles(data.subtitles);
        onChangeSubtitleSettings({ ...subtitleSettings, enabled: true });
      }
    } catch {
      setSubError("Erreur réseau lors de la génération des sous-titres.");
    } finally {
      setSubLoading(false);
    }
  };

  const updateClip = (id: string, patch: Partial<TimelineClip>, saveHistory = false) => {
    const next = clips.map((c) => (c.id === id ? { ...c, ...patch } : c));
    if (saveHistory) commitClips(next);
    else onSetClips(next);
  };

  const moveClip = (id: string, dir: -1 | 1) => {
    const idx = clips.findIndex((c) => c.id === id);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= clips.length) return;
    const next = [...clips];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    commitClips(next);
  };

  // Drag-to-trim clip edge directly on timeline
  const startClipTrim = (
    e: React.MouseEvent,
    clip: TimelineClip,
    edge: "start" | "end",
  ) => {
    e.stopPropagation();
    const track = timelineTrackRef.current;
    if (!track || duration <= 0) return;
    setPastClips((p) => [...p.slice(-19), clips]);
    setFutureClips([]);

    const rect = track.getBoundingClientRect();
    const onMove = (ev: MouseEvent) => {
      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const targetTime = Number((ratio * duration).toFixed(2));
      if (edge === "start") {
        const clamped = Math.max(0, Math.min(clip.end - 0.8, targetTime));
        updateClip(clip.id, { start: clamped }, false);
      } else {
        const clamped = Math.min(duration, Math.max(clip.start + 0.8, targetTime));
        updateClip(clip.id, { end: clamped }, false);
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const toggleMusicPreview = () => {
    if (musicPreviewing) {
      musicPlayerRef.current?.stop();
      setMusicPreviewing(false);
      return;
    }
    if (musicSettings.mood === "none") return;
    musicPlayerRef.current?.start(
      musicSettings.mood,
      musicSettings.bpm,
      musicSettings.musicVolume,
    );
    setMusicPreviewing(true);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (mainVideoRef.current) mainVideoRef.current.muted = next;
  };

  const editedDuration = clips.reduce((acc, c) => acc + Math.max(0, c.end - c.start), 0);
  const deadAirSaved = Math.max(0, duration - editedDuration);

  const rulerTicks = useMemo(() => {
    const total = Math.max(1, duration);
    const step = total <= 15 ? 2 : total <= 45 ? 5 : total <= 120 ? 15 : 30;
    const ticks: number[] = [];
    for (let t = 0; t <= total; t += step) ticks.push(t);
    return ticks;
  }, [duration]);

  const handleExportSrt = () => {
    if (subtitles.length === 0) return;
    downloadTextFile(
      buildSrtContent(subtitles),
      `${projectTitle.toLowerCase().replace(/\s+/g, "-") || "cutia"}.srt`,
    );
  };

  // --- Empty Studio State with Drag & Drop ---
  if (!primaryUrl) {
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDropFile}
        className="cutia-enter mx-auto w-full max-w-[1380px] px-4 py-8 sm:px-6"
      >
        <div
          className={`relative overflow-hidden rounded-2xl border transition-colors bg-[#12151D] ${
            dragOver ? "border-[#FF4D4D]" : "border-white/10"
          }`}
        >
          <img
            src="/src/assets/images/studio_empty_canvas_1798481811262.jpg"
            alt="Studio de montage vidéo Cutia"
            referrerPolicy="no-referrer"
            className="h-[480px] w-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D12] via-[#0B0D12]/65 to-transparent" />
          <div className="absolute inset-0 flex flex-col justify-end p-8 sm:p-12">
            <p className="text-xs font-medium text-zinc-300">
              Studio IA gaming & créateurs · 16:9 et 9:16
            </p>
            <h1 className="mt-2 max-w-2xl text-3xl font-bold tracking-tight text-white sm:text-5xl">
              Montez vos meilleurs moments en quelques secondes
            </h1>
            <p className="mt-3 max-w-xl text-sm text-zinc-300 sm:text-base">
              Glissez-déposez une vidéo ici ou démarrez une capture sans coupure. L'IA détecte les rires et actions, supprime les temps morts, sous-titre en français et alterne entre vos écrans.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#FF4D4D] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#ff3b3b] whitespace-nowrap">
                <Upload className="h-4 w-4" />
                Importer une vidéo
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onImportPrimary(f);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={onGoToRecorder}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#12151D]/90 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#1E2433] whitespace-nowrap"
              >
                <Video className="h-4 w-4" />
                Enregistrer l'écran
              </button>
              <button
                type="button"
                onClick={handleLoadDemo}
                disabled={demoLoading}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-medium text-zinc-100 transition-colors hover:bg-white/10 disabled:opacity-60 whitespace-nowrap"
              >
                <Wand2 className="h-4 w-4" />
                {demoLoading ? "Préparation de la démo…" : "Tester avec une séquence démo"}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDropFile}
      className="cutia-enter mx-auto w-full max-w-[1440px] space-y-4 px-4 py-4 sm:px-6"
    >
      {/* Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <input
            type="text"
            value={projectTitle}
            onChange={(e) => onChangeTitle(e.target.value)}
            aria-label="Titre du projet"
            className="w-full max-w-xs truncate rounded-lg border border-transparent bg-transparent px-2 py-1 font-display text-lg font-semibold text-white transition-colors hover:border-white/10 focus:border-[#FF4D4D] focus:bg-[#12151D] focus:outline-none"
          />
          <span className="hidden text-xs text-zinc-400 sm:inline">
            {formatTime(editedDuration || duration)}
            {deadAirSaved >= 1 ? ` · −${formatTime(deadAirSaved)} coupés` : ""}
            {" · "}
            {unsavedChanges ? "Non sauvegardé" : "Sauvegardé"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#12151D] p-1">
            <button
              type="button"
              onClick={() => onChangeAspectRatio("16:9")}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                aspectRatio === "16:9" ? "bg-[#23293A] text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              16:9 YouTube
            </button>
            <button
              type="button"
              onClick={() => onChangeAspectRatio("9:16")}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                aspectRatio === "9:16" ? "bg-[#23293A] text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              9:16 Shorts / TikTok
            </button>
          </div>

          <button
            type="button"
            onClick={handleUndo}
            disabled={pastClips.length === 0}
            title="Annuler (Ctrl+Z)"
            className="rounded-lg border border-white/10 bg-[#181C26] p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={futureClips.length === 0}
            title="Rétablir (Ctrl+Maj+Z)"
            className="rounded-lg border border-white/10 bg-[#181C26] p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onSaveProject}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#181C26] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            Sauvegarder
          </button>
          <button
            type="button"
            onClick={onTriggerExport}
            disabled={exportProgress.active}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF4D4D] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#ff3b3b] disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            {exportProgress.active ? `Export ${exportProgress.percent} %` : "Exporter .webm"}
          </button>
        </div>
      </div>

      {/* Export Progress Bar */}
      {exportProgress.active && (
        <div className="rounded-xl border border-white/10 bg-[#12151D] p-3">
          <div className="flex items-center justify-between text-xs text-zinc-200">
            <span>{exportProgress.label}</span>
            <span className="font-mono tabular-nums text-white">{exportProgress.percent} %</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#0B0D12]">
            <div
              className="h-full bg-[#FF4D4D] transition-all duration-150"
              style={{ width: `${exportProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Monitor + Inspector */}
      <div className="grid gap-5 lg:grid-cols-[1fr_370px]">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-[#12151D] p-1">
                <button
                  type="button"
                  onClick={() => setPreviewMode("final")}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    previewMode === "final" ? "bg-[#23293A] text-white" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Montage final
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("raw")}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    previewMode === "raw" ? "bg-[#23293A] text-white" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Vidéo brute
                </button>
              </div>
              <span className="hidden text-xs text-zinc-400 md:inline">
                {ANGLE_LABELS[activeAngle]}
              </span>
            </div>

            {/* Live color preset quick selector */}
            <div className="flex items-center gap-1 rounded-lg bg-[#12151D] p-1">
              {COLOR_PRESETS.map((cp) => (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() => onChangeColorPreset(cp.id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    colorPreset === cp.id ? "bg-[#23293A] text-white" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {cp.label}
                </button>
              ))}
            </div>
          </div>

          <div
            className={`relative flex items-center justify-center rounded-2xl border bg-[#08090D] p-3 transition-colors ${
              dragOver ? "border-[#FF4D4D]" : "border-white/10"
            }`}
          >
            <div
              className={`relative w-full overflow-hidden rounded-xl bg-black transition-transform duration-200 ${
                aspectRatio === "9:16"
                  ? "aspect-[9/16] max-h-[50vh] max-w-[290px]"
                  : "aspect-video max-h-[50vh]"
              } ${zoomActive ? "scale-[1.07]" : "scale-100"}`}
            >
              <video
                ref={mainVideoRef}
                src={primaryUrl}
                playsInline
                style={{ filter: filterCss }}
                className={`object-cover ${
                  activeAngle === "secondary" && secondaryUrl
                    ? "hidden"
                    : activeAngle === "split" && secondaryUrl
                      ? aspectRatio === "9:16"
                        ? "h-1/2 w-full"
                        : "absolute inset-y-0 left-0 h-full w-1/2"
                      : "h-full w-full"
                }`}
              />

              {secondaryUrl && (
                <video
                  ref={secVideoRef}
                  src={secondaryUrl}
                  muted
                  playsInline
                  style={{ filter: filterCss }}
                  className={`object-cover ${
                    activeAngle === "main"
                      ? "hidden"
                      : activeAngle === "split"
                        ? aspectRatio === "9:16"
                          ? "h-1/2 w-full border-t-2 border-[#FF4D4D]"
                          : "absolute inset-y-0 right-0 h-full w-1/2 border-l-2 border-[#FF4D4D]"
                        : "h-full w-full"
                  }`}
                />
              )}

              {flashActive && <div className="pointer-events-none absolute inset-0 bg-white/85" />}

              {activeSubtitle && (
                <div
                  className="pointer-events-none absolute inset-x-4 text-center"
                  style={{ top: `${subtitleSettings.positionY}%`, transform: "translateY(-50%)" }}
                >
                  <span
                    className={
                      subtitleSettings.style === "tiktok"
                        ? "inline-block font-display font-extrabold uppercase tracking-tight text-yellow-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]"
                        : subtitleSettings.style === "neon"
                          ? "inline-block font-display font-bold text-sky-100 drop-shadow-[0_0_12px_rgba(56,189,248,0.95)]"
                          : subtitleSettings.style === "youtube"
                            ? "inline-block rounded bg-black/80 px-2.5 py-1 font-medium text-white"
                            : "inline-block font-medium text-zinc-50 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
                    }
                    style={{
                      fontSize: `${Math.round((aspectRatio === "9:16" ? 17 : 22) * subtitleSettings.size)}px`,
                    }}
                  >
                    {activeSubtitle.text}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Transport Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#12151D] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FF4D4D] text-white transition-colors hover:bg-[#ff3b3b]"
                aria-label={playing ? "Pause (Espace)" : "Lecture (Espace)"}
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="rounded-lg p-2 text-zinc-300 hover:bg-white/10 hover:text-white"
                aria-label={muted ? "Activer le son" : "Couper le son"}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <span className="ml-1 font-mono text-xs tabular-nums text-white">
                {formatTimePrecise(currentTime)}{" "}
                <span className="text-zinc-500">/ {formatTimePrecise(duration)}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSplitAtPlayhead}
                disabled={clips.length === 0}
                title="Raccourci : S"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#181C26] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-40 whitespace-nowrap"
              >
                <Scissors className="h-3.5 w-3.5" />
                Scinder
              </button>
              <button
                type="button"
                onClick={addMarkerAtPlayhead}
                title="Raccourci : M"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#181C26] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
              >
                <Flag className="h-3.5 w-3.5 text-amber-400" />
                Marqueur
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#181C26] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 whitespace-nowrap">
                <Users className="h-3.5 w-3.5" />
                {secondaryUrl ? "Changer 2e écran" : "2e écran"}
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onImportSecondary(f);
                  }}
                />
              </label>
            </div>
          </div>
        </div>

        {/* Right Studio Inspector */}
        <aside className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#12151D]">
          <div className="grid grid-cols-4 border-b border-white/10 bg-[#0E1118] p-1">
            {(
              [
                { id: "ai", label: "IA", Icon: Wand2 },
                { id: "subtitles", label: "Texte", Icon: Subtitles },
                { id: "music", label: "Musique", Icon: Music },
                { id: "clip", label: "Clip", Icon: SlidersHorizontal },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setInspectorTab(id)}
                className={`inline-flex flex-col items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium transition-colors ${
                  inspectorTab === id ? "bg-[#1D2230] text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="max-h-[54vh] flex-1 space-y-4 overflow-y-auto p-4">
            {inspectorTab === "ai" && (
              <>
                <div>
                  <h3 className="text-sm font-semibold text-white">Style de montage IA</h3>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeEditingStyle(opt.id)}
                        className={`rounded-xl border p-2.5 text-left transition-colors ${
                          editingStyle === opt.id
                            ? "border-[#FF4D4D] bg-[#FF4D4D]/12 text-white"
                            : "border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-white/25"
                        }`}
                      >
                        <div className="text-xs font-semibold">{opt.label}</div>
                        <div className="mt-0.5 text-[11px] text-zinc-400">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Consignes libres pour l'IA
                  </label>
                  <textarea
                    rows={3}
                    value={instructions}
                    onChange={(e) => onChangeInstructions(e.target.value)}
                    placeholder="Ex. Garde les fous rires, coupe les chargements et passe en double écran quand on crie ensemble."
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B0D12] p-3 text-xs text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleAnalyzeWithAI}
                  disabled={aiLoading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D4D] px-4 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#ff3b3b] disabled:opacity-60"
                >
                  <Wand2 className="h-4 w-4" />
                  {aiLoading ? "Analyse IA en cours…" : "Monter automatiquement avec l'IA"}
                </button>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={handleInstantPeakCut}
                    className="rounded-xl border border-white/10 bg-[#181C26] px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10"
                  >
                    Couper les temps morts
                  </button>
                  <button
                    type="button"
                    onClick={handleAutoMultiAngle}
                    disabled={!secondaryUrl || clips.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#181C26] px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 disabled:opacity-40"
                  >
                    <Columns2 className="h-3.5 w-3.5" />
                    Alterner angles
                  </button>
                </div>

                {secondaryUrl && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B0D12] p-3">
                    <div className="min-w-0">
                      <div className="text-[11px] text-zinc-400">2e angle actif</div>
                      <div className="truncate text-xs font-medium text-white">{secondaryLabel}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={onSwapAngles}
                        title="Inverser écran principal et 2e écran"
                        className="rounded-lg border border-white/10 p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={onClearSecondary}
                        title="Retirer le 2e angle"
                        className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-300"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {aiError && (
                  <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-200">
                    {aiError}
                  </p>
                )}
                {aiSummary && (
                  <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-3 text-xs text-zinc-300">
                    <span className="font-semibold text-white">Stratégie : </span>
                    {aiSummary}
                  </div>
                )}
              </>
            )}

            {inspectorTab === "subtitles" && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">Sous-titres français</span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSubtitleSettings({
                        ...subtitleSettings,
                        enabled: !subtitleSettings.enabled,
                      })
                    }
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                      subtitleSettings.enabled ? "bg-[#FF4D4D]/20 text-[#FF8A8A]" : "bg-white/5 text-zinc-400"
                    }`}
                  >
                    {subtitleSettings.enabled ? "Affichés" : "Masqués"}
                  </button>
                </div>

                <div>
                  <label className="block text-xs text-zinc-400">Style visuel</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {SUBTITLE_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          onChangeSubtitleSettings({ ...subtitleSettings, style: st.id })
                        }
                        className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                          subtitleSettings.style === st.id
                            ? "border-[#FF4D4D] bg-[#FF4D4D]/12 text-white"
                            : "border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-white/25"
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400">
                      <span>Taille</span>
                      <span className="font-mono text-white">{subtitleSettings.size.toFixed(1)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.6}
                      step={0.1}
                      value={subtitleSettings.size}
                      onChange={(e) =>
                        onChangeSubtitleSettings({
                          ...subtitleSettings,
                          size: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400">
                      <span>Position Y</span>
                      <span className="font-mono text-white">{subtitleSettings.positionY} %</span>
                    </div>
                    <input
                      type="range"
                      min={18}
                      max={90}
                      step={2}
                      value={subtitleSettings.positionY}
                      onChange={(e) =>
                        onChangeSubtitleSettings({
                          ...subtitleSettings,
                          positionY: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-zinc-400">
                    Paroles ou contexte (optionnel)
                  </label>
                  <input
                    type="text"
                    value={subHint}
                    onChange={(e) => setSubHint(e.target.value)}
                    placeholder="Ex. « Oh non j'ai raté le saut ! »"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleGenerateSubtitles}
                    disabled={subLoading}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FF4D4D] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#ff3b3b] disabled:opacity-60"
                  >
                    <Subtitles className="h-3.5 w-3.5" />
                    {subLoading ? "Génération…" : "Générer avec l'IA"}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSrt}
                    disabled={subtitles.length === 0}
                    className="rounded-xl border border-white/10 bg-[#181C26] px-3 py-2.5 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-40 whitespace-nowrap"
                  >
                    .SRT
                  </button>
                </div>

                {subError && (
                  <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-200">
                    {subError}
                  </p>
                )}

                <div className="space-y-2 border-t border-white/10 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-300">
                      Lignes ({subtitles.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onSetSubtitles([
                          ...subtitles,
                          {
                            id: `sub-${Date.now()}`,
                            start: Number(currentTime.toFixed(1)),
                            end: Number(Math.min(duration, currentTime + 2.5).toFixed(1)),
                            text: "Nouveau sous-titre",
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs text-[#FF8A8A] hover:text-[#FF4D4D]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Ajouter
                    </button>
                  </div>

                  {subtitles.map((cue) => (
                    <div key={cue.id} className="space-y-1.5 rounded-lg border border-white/10 bg-[#0B0D12] p-2.5">
                      <div className="flex items-center gap-2 text-[11px]">
                        <input
                          type="number"
                          step="0.1"
                          value={cue.start}
                          onChange={(e) =>
                            onSetSubtitles(
                              subtitles.map((s) =>
                                s.id === cue.id ? { ...s, start: Number(e.target.value) } : s,
                              ),
                            )
                          }
                          className="w-16 rounded border border-white/10 bg-[#12151D] px-1.5 py-0.5 font-mono text-white"
                        />
                        <span className="text-zinc-500">→</span>
                        <input
                          type="number"
                          step="0.1"
                          value={cue.end}
                          onChange={(e) =>
                            onSetSubtitles(
                              subtitles.map((s) =>
                                s.id === cue.id ? { ...s, end: Number(e.target.value) } : s,
                              ),
                            )
                          }
                          className="w-16 rounded border border-white/10 bg-[#12151D] px-1.5 py-0.5 font-mono text-white"
                        />
                        <button
                          type="button"
                          onClick={() => seekTo(cue.start)}
                          className="text-[10px] text-zinc-400 hover:text-white"
                        >
                          Aller
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetSubtitles(subtitles.filter((s) => s.id !== cue.id))}
                          className="ml-auto text-zinc-500 hover:text-red-300"
                          aria-label="Supprimer le sous-titre"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={cue.text}
                        onChange={(e) =>
                          onSetSubtitles(
                            subtitles.map((s) =>
                              s.id === cue.id ? { ...s, text: e.target.value } : s,
                            ),
                          )
                        }
                        className="w-full rounded border border-white/10 bg-[#12151D] px-2 py-1 text-xs text-white focus:border-[#FF4D4D] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            {inspectorTab === "music" && (
              <>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Musique de fond</h3>
                  <button
                    type="button"
                    onClick={toggleMusicPreview}
                    disabled={musicSettings.mood === "none"}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#181C26] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-40"
                  >
                    {musicPreviewing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {musicPreviewing ? "Arrêter" : "Écouter"}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {MUSIC_MOODS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        onChangeMusicSettings({
                          ...musicSettings,
                          mood: m.id as MusicMoodId,
                          bpm: m.defaultBpm,
                        })
                      }
                      className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        musicSettings.mood === m.id
                          ? "border-[#FF4D4D] bg-[#FF4D4D]/12 text-white"
                          : "border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-white/25"
                      }`}
                    >
                      <div className="text-xs font-semibold">{m.label}</div>
                      <div className="truncate text-[10px] text-zinc-400">{m.description}</div>
                    </button>
                  ))}
                </div>

                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-[#0B0D12] p-3 text-xs text-zinc-200 transition-colors hover:border-[#FF4D4D]">
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {musicSettings.customFileName
                      ? `Audio : ${musicSettings.customFileName}`
                      : "Importer MP3, WAV ou vidéo (audio seul)"}
                  </span>
                  <input
                    type="file"
                    accept="audio/*,video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onImportAudio(f);
                    }}
                  />
                </label>

                <div className="space-y-3 border-t border-white/10 pt-3">
                  <div>
                    <div className="flex justify-between text-xs text-zinc-400">
                      <span>Volume musique</span>
                      <span className="font-mono text-white">
                        {Math.round(musicSettings.musicVolume * 100)} %
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={musicSettings.musicVolume}
                      onChange={(e) =>
                        onChangeMusicSettings({
                          ...musicSettings,
                          musicVolume: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-zinc-400">
                      <span>Volume voix originale</span>
                      <span className="font-mono text-white">
                        {Math.round(musicSettings.originalVolume * 100)} %
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={musicSettings.originalVolume}
                      onChange={(e) =>
                        onChangeMusicSettings({
                          ...musicSettings,
                          originalVolume: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-zinc-400">
                      <span>Tempo</span>
                      <span className="font-mono text-white">{musicSettings.bpm} BPM</span>
                    </div>
                    <input
                      type="range"
                      min={75}
                      max={175}
                      step={1}
                      value={musicSettings.bpm}
                      onChange={(e) =>
                        onChangeMusicSettings({
                          ...musicSettings,
                          bpm: Number(e.target.value),
                        })
                      }
                      className="mt-2 w-full"
                    />
                  </div>
                </div>
              </>
            )}

            {inspectorTab === "clip" && (
              <>
                {selectedClip ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs text-zinc-400">Titre du clip</label>
                      <input
                        type="text"
                        value={selectedClip.title}
                        onChange={(e) => updateClip(selectedClip.id, { title: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 text-xs text-white focus:border-[#FF4D4D] focus:outline-none"
                      />
                    </div>
                    {selectedClip.reason && (
                      <p className="text-[11px] text-zinc-400">{selectedClip.reason}</p>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-zinc-400">Début (s)</label>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          max={Math.max(0, selectedClip.end - 0.5)}
                          value={selectedClip.start}
                          onChange={(e) =>
                            updateClip(
                              selectedClip.id,
                              { start: Math.max(0, Number(e.target.value)) },
                              true,
                            )
                          }
                          className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-2.5 py-2 font-mono text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400">Fin (s)</label>
                        <input
                          type="number"
                          step="0.1"
                          min={selectedClip.start + 0.5}
                          max={duration}
                          value={selectedClip.end}
                          onChange={(e) =>
                            updateClip(
                              selectedClip.id,
                              { end: Math.min(duration, Number(e.target.value)) },
                              true,
                            )
                          }
                          className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-2.5 py-2 font-mono text-xs text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-zinc-400">Transition</label>
                      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                        {(["cut", "zoom", "flash"] as const).map((tr) => (
                          <button
                            key={tr}
                            type="button"
                            onClick={() => updateClip(selectedClip.id, { transition: tr }, true)}
                            className={`rounded-lg border px-2 py-2 text-[11px] font-medium transition-colors ${
                              selectedClip.transition === tr
                                ? "border-[#FF4D4D] bg-[#FF4D4D]/12 text-white"
                                : "border-white/10 bg-[#0B0D12] text-zinc-300"
                            }`}
                          >
                            {TRANSITION_LABELS[tr]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-zinc-400">Angle caméra</label>
                      <div className="mt-1.5 space-y-1.5">
                        {(["main", "secondary", "split"] as const).map((ang) => (
                          <button
                            key={ang}
                            type="button"
                            disabled={ang !== "main" && !secondaryUrl}
                            onClick={() => updateClip(selectedClip.id, { angle: ang }, true)}
                            className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:opacity-40 ${
                              selectedClip.angle === ang
                                ? "border-[#FF4D4D] bg-[#FF4D4D]/12 text-white"
                                : "border-white/10 bg-[#0B0D12] text-zinc-300"
                            }`}
                          >
                            <span>{ANGLE_LABELS[ang]}</span>
                            {ang !== "main" && !secondaryUrl && (
                              <span className="text-[10px] text-zinc-500">2e écran requis</span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 border-t border-white/10 pt-3">
                      <button
                        type="button"
                        onClick={() => moveClip(selectedClip.id, -1)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#181C26] py-2 text-xs text-white hover:bg-white/10"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Avancer
                      </button>
                      <button
                        type="button"
                        onClick={() => moveClip(selectedClip.id, 1)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#181C26] py-2 text-xs text-white hover:bg-white/10"
                      >
                        Reculer
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteClip(selectedClip.id)}
                        aria-label="Supprimer le clip"
                        className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-red-300 hover:bg-red-500/20"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">
                    Sélectionnez un clip sur la timeline pour modifier ses bornes, sa transition ou son angle caméra.
                  </p>
                )}
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Pro Multi-Track Proportional NLE Timeline */}
      <section className="rounded-2xl border border-white/10 bg-[#12151D] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-white">Timeline multi-pistes</span>
            <span className="hidden sm:inline">
              Espace : Lecture · S : Scinder · M : Marqueur · ←/→ : ±1 s
            </span>
          </div>
          <span className="font-mono tabular-nums text-zinc-300">
            {clips.length} clips · {subtitles.length} textes · {markers.length} marqueurs
          </span>
        </div>

        <div
          ref={timelineTrackRef}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            setHoverTime(ratio * duration);
          }}
          onMouseLeave={() => setHoverTime(null)}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            seekTo(ratio * duration);
          }}
          className="relative cursor-pointer space-y-1.5 select-none"
        >
          {/* Ruler ticks */}
          <div className="relative h-5 border-b border-white/10 text-[10px] font-mono tabular-nums text-zinc-500">
            {rulerTicks.map((t) => (
              <span
                key={t}
                style={{ left: `${duration > 0 ? Math.min(96, (t / duration) * 100) : 0}%` }}
                className="absolute top-0"
              >
                {formatTime(t)}
              </span>
            ))}
            {hoverTime !== null && (
              <span
                style={{ left: `${duration > 0 ? Math.min(92, (hoverTime / duration) * 100) : 0}%` }}
                className="absolute top-0 rounded bg-white/15 px-1 text-white"
              >
                {formatTimePrecise(hoverTime)}
              </span>
            )}
          </div>

          {/* Track 1: Proportional Video Clips with drag-to-trim handles */}
          <div className="relative h-12 overflow-hidden rounded-lg border border-white/8 bg-[#0B0D12]">
            {clips.map((clip, idx) => {
              const leftPct = duration > 0 ? (clip.start / duration) * 100 : 0;
              const widthPct = duration > 0 ? Math.max(2.5, ((clip.end - clip.start) / duration) * 100) : 100;
              const selected = clip.id === selectedClipId;
              const angleBg =
                clip.angle === "secondary" && secondaryUrl
                  ? "bg-amber-500/25 border-amber-400/70"
                  : clip.angle === "split" && secondaryUrl
                    ? "bg-gradient-to-b from-[#FF4D4D]/30 to-amber-500/30 border-white/60"
                    : "bg-[#FF4D4D]/22 border-[#FF4D4D]/75";

              return (
                <div
                  key={clip.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedClipId(clip.id);
                    setActiveClipIndex(idx);
                    seekTo(clip.start);
                    setInspectorTab("clip");
                  }}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute top-1 bottom-1 flex items-center overflow-hidden rounded-md border px-2 text-left transition-colors ${angleBg} ${
                    selected ? "ring-1 ring-white" : "opacity-90 hover:opacity-100"
                  }`}
                >
                  {/* Left trim handle */}
                  <div
                    onMouseDown={(e) => startClipTrim(e, clip, "start")}
                    title="Glisser pour ajuster le début"
                    className="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-white/25 hover:bg-white/60"
                  />
                  <span className="truncate pl-1.5 text-[11px] font-semibold text-white">
                    {clip.title}
                  </span>
                  {/* Right trim handle */}
                  <div
                    onMouseDown={(e) => startClipTrim(e, clip, "end")}
                    title="Glisser pour ajuster la fin"
                    className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-white/25 hover:bg-white/60"
                  />
                </div>
              );
            })}
          </div>

          {/* Track 2: Proportional Subtitles Track */}
          <div className="relative h-7 overflow-hidden rounded-lg border border-white/8 bg-[#0B0D12]">
            {subtitles.length === 0 ? (
              <span className="flex h-full items-center px-3 text-[10px] text-zinc-600">
                Piste sous-titres
              </span>
            ) : (
              subtitles.map((cue) => {
                const leftPct = duration > 0 ? (cue.start / duration) * 100 : 0;
                const widthPct = duration > 0 ? Math.max(2, ((cue.end - cue.start) / duration) * 100) : 10;
                return (
                  <div
                    key={cue.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      seekTo(cue.start);
                      setInspectorTab("subtitles");
                    }}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className="absolute top-1 bottom-1 flex items-center overflow-hidden rounded border border-sky-400/40 bg-sky-500/20 px-1.5 text-[10px] text-sky-100 hover:bg-sky-500/35"
                  >
                    <span className="truncate">{cue.text}</span>
                  </div>
                );
              })
            )}
          </div>

          {/* Track 3: Audio Waveform + Markers */}
          <div className="relative h-12 overflow-hidden rounded-lg border border-white/8 bg-[#0B0D12]">
            <div className="flex h-full items-center gap-[2px] px-1">
              {waveform.map((val, idx) => {
                const t = (idx / Math.max(1, waveform.length)) * duration;
                const inAnyClip = clips.some((c) => t >= c.start && t <= c.end);
                return (
                  <div
                    key={idx}
                    className="flex-1 rounded-full transition-colors"
                    style={{
                      height: `${Math.max(12, Math.round(val * 86))}%`,
                      backgroundColor: inAnyClip
                        ? "rgba(255,77,77,0.72)"
                        : "rgba(255,255,255,0.16)",
                    }}
                  />
                );
              })}
            </div>
            {markers.map((m) => (
              <div
                key={m.id}
                title={`${m.label} (${formatTime(m.time)})`}
                style={{ left: `${duration > 0 ? (m.time / duration) * 100 : 0}%` }}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-amber-400/90"
              >
                <Flag className="mt-1 -ml-1.5 h-3 w-3 text-amber-400" />
              </div>
            ))}
          </div>

          {/* Global Playhead spanning all tracks */}
          <div
            style={{ left: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
            className="pointer-events-none absolute top-5 bottom-0 z-10 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)]"
          >
            <div className="-ml-1.5 h-2.5 w-3.5 rounded-b-sm bg-white" />
          </div>
        </div>
      </section>
    </div>
  );
}
