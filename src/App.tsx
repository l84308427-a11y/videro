import { useCallback, useEffect, useState } from "react";
import type {
  AspectRatio,
  AudioPeak,
  ColorPreset,
  EditingStyle,
  ExportQuality,
  FriendItem,
  HighlightMarker,
  MusicSettings,
  NavSection,
  ProjectSummary,
  RecordedTake,
  SubtitleCue,
  SubtitleSettings,
  TimelineClip,
  UserProfile,
} from "./types/cutia";
import { LiveCaptureView } from "./components/LiveCaptureView";
import { SecondPreviewView } from "./components/SecondPreviewView";
import { StudioPanel } from "./components/StudioPanel";
import { RecorderPanel } from "./components/RecorderPanel";
import { TeamPanel } from "./components/TeamPanel";
import { ProjectsPanel } from "./components/ProjectsPanel";
import { ImportExportModal } from "./components/ImportExportModal";
import { AccountModal } from "./components/AccountModal";
import {
  getOrCreateLocalProfile,
  loadLocalFriends,
  loadLocalProjects,
  saveLocalFriends,
  saveLocalProfile,
  saveLocalProjects,
} from "./utils/storage";
import { decodeAudioFromFile } from "./utils/musicEngine";
import { extractWaveformAndPeaks } from "./utils/videoAnalysis";
import { renderFinalWebm } from "./utils/exportRenderer";
import { buildSrtContent, downloadBlob, downloadTextFile } from "./utils/format";

const DEFAULT_SUBTITLE_SETTINGS: SubtitleSettings = {
  enabled: true,
  style: "tiktok",
  size: 1.0,
  positionY: 82,
};

const DEFAULT_MUSIC_SETTINGS: MusicSettings = {
  mood: "none",
  musicVolume: 0.3,
  originalVolume: 0.9,
  bpm: 126,
};

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const urlMode = params.get("mode");
  const urlRoom = (params.get("room") || "CT0000").toUpperCase();

  if (urlMode === "phone-cam" || urlMode === "friend-screen") {
    return <LiveCaptureView mode={urlMode} roomId={urlRoom} />;
  }
  if (urlMode === "preview-window") {
    return <SecondPreviewView />;
  }

  return <CutiaShell />;
}

function CutiaShell() {
  const [section, setSection] = useState<NavSection>("studio");
  const [toast, setToast] = useState<string>("");

  const [user, setUser] = useState<UserProfile>(() => getOrCreateLocalProfile());
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [ioModalOpen, setIoModalOpen] = useState(false);

  const [projects, setProjects] = useState<ProjectSummary[]>(() => loadLocalProjects());
  const [friends, setFriends] = useState<FriendItem[]>(() => loadLocalFriends());

  const [projectId, setProjectId] = useState<string>(() => `proj-${Date.now()}`);
  const [projectTitle, setProjectTitle] = useState("Nouveau montage");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9");
  const [editingStyle, setEditingStyle] = useState<EditingStyle>("dynamique");
  const [instructions, setInstructions] = useState("");
  const [colorPreset, setColorPreset] = useState<ColorPreset>("naturel");
  const [exportQuality, setExportQuality] = useState<ExportQuality>("hq");
  const [unsavedChanges, setUnsavedChanges] = useState(false);

  const [primaryUrl, setPrimaryUrl] = useState<string | null>(null);
  const [secondaryUrl, setSecondaryUrl] = useState<string | null>(null);
  const [secondaryLabel, setSecondaryLabel] = useState("2e écran");
  const [duration, setDuration] = useState(0);
  const [waveform, setWaveform] = useState<number[]>(() =>
    Array.from({ length: 96 }, (_, i) => 0.22 + 0.15 * Math.abs(Math.sin(i * 0.25))),
  );
  const [peaks, setPeaks] = useState<AudioPeak[]>([]);
  const [markers, setMarkers] = useState<HighlightMarker[]>([]);
  const [clips, setClips] = useState<TimelineClip[]>([]);
  const [subtitles, setSubtitles] = useState<SubtitleCue[]>([]);
  const [subtitleSettings, setSubtitleSettings] = useState<SubtitleSettings>(
    DEFAULT_SUBTITLE_SETTINGS,
  );
  const [musicSettings, setMusicSettings] = useState<MusicSettings>(DEFAULT_MUSIC_SETTINGS);
  const [customAudioBuffer, setCustomAudioBuffer] = useState<AudioBuffer | null>(null);

  const [exportProgress, setExportProgress] = useState({
    active: false,
    percent: 0,
    label: "",
  });

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? "" : current));
    }, 3400);
  }, []);

  useEffect(() => {
    saveLocalProjects(projects);
  }, [projects]);

  useEffect(() => {
    saveLocalFriends(friends);
  }, [friends]);

  const syncFromServer = useCallback(async (token: string) => {
    try {
      const [pRes, fRes] = await Promise.all([
        fetch("/api/projects", { headers: { Authorization: `Bearer ${token}` } }),
        fetch("/api/friends", { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (pRes.ok) {
        const pData = (await pRes.json()) as { projects?: ProjectSummary[] };
        if (Array.isArray(pData.projects)) setProjects(pData.projects);
      }
      if (fRes.ok) {
        const fData = (await fRes.json()) as { friends?: FriendItem[] };
        if (Array.isArray(fData.friends)) setFriends(fData.friends);
      }
    } catch {
      // Keep local copies safely
    }
  }, []);

  const handleAuthSuccess = (nextUser: UserProfile, token: string | null) => {
    setUser(nextUser);
    saveLocalProfile(nextUser);
    setAuthToken(token);
    if (token) {
      void syncFromServer(token);
      notify(`Connecté en tant que ${nextUser.name}`);
    }
  };

  const handleLogout = async () => {
    if (authToken) {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthToken(null);
    const local = getOrCreateLocalProfile();
    setUser(local);
    notify("Déconnecté. Votre profil local reste disponible.");
  };

  const readVideoDuration = (url: string): Promise<number> =>
    new Promise((resolve) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.src = url;
      v.onloadedmetadata = () => resolve(Number.isFinite(v.duration) ? v.duration : 10);
      v.onerror = () => resolve(10);
    });

  const handleImportPrimary = async (file: File) => {
    const url = URL.createObjectURL(file);
    const dur = await readVideoDuration(url);
    setPrimaryUrl(url);
    setDuration(dur);
    setProjectId(`proj-${Date.now()}`);
    setProjectTitle(file.name.replace(/\.[^.]+$/, "") || "Nouveau montage");
    setClips([
      {
        id: `clip-${Date.now()}-0`,
        title: "Séquence complète",
        start: 0,
        end: Number(dur.toFixed(2)),
        transition: "cut",
        angle: "main",
      },
    ]);
    setSubtitles([]);
    setMarkers([]);
    setUnsavedChanges(true);
    setSection("studio");
    notify("Vidéo principale importée. Analyse audio en cours…");
    const analysed = await extractWaveformAndPeaks(file);
    setWaveform(analysed.waveform);
    setPeaks(analysed.peaks);
  };

  const handleImportSecondary = (file: File) => {
    const url = URL.createObjectURL(file);
    setSecondaryUrl(url);
    setSecondaryLabel(file.name.replace(/\.[^.]+$/, "") || "2e écran");
    setUnsavedChanges(true);
    setSection("studio");
    notify("2e écran importé. Le montage multi-angles est activé.");
  };

  const handleSwapAngles = () => {
    if (!primaryUrl || !secondaryUrl) return;
    const prevPrimary = primaryUrl;
    setPrimaryUrl(secondaryUrl);
    setSecondaryUrl(prevPrimary);
    setSecondaryLabel("Ancien écran principal");
    setUnsavedChanges(true);
    notify("Écran principal et 2e angle inversés.");
  };

  const handleImportAudio = async (file: File) => {
    try {
      const buffer = await decodeAudioFromFile(file);
      setCustomAudioBuffer(buffer);
      setMusicSettings((prev) => ({
        ...prev,
        mood: "custom",
        customFileName: file.name,
      }));
      setUnsavedChanges(true);
      notify("Piste audio extraite et prête pour le mixage.");
    } catch {
      notify("Impossible de lire la piste audio de ce fichier.");
    }
  };

  const handleSendRecordedTake = async (take: RecordedTake) => {
    setPrimaryUrl(take.url);
    setDuration(take.duration);
    setProjectId(`proj-${Date.now()}`);
    setProjectTitle(take.title);
    setMarkers(take.markers);
    setClips([
      {
        id: `clip-${Date.now()}-0`,
        title: "Capture brute",
        start: 0,
        end: Number(take.duration.toFixed(2)),
        transition: "cut",
        angle: "main",
      },
    ]);
    setUnsavedChanges(true);
    setSection("studio");
    notify("Enregistrement chargé dans le Studio.");
    const analysed = await extractWaveformAndPeaks(take.blob);
    setWaveform(analysed.waveform);
    setPeaks(take.peaks.length > 0 ? take.peaks : analysed.peaks);
  };

  const handleLoadDemoSession = async (
    primary: { blob: Blob; url: string; duration: number; peaks: AudioPeak[] },
    secondary: { blob: Blob; url: string; duration: number; peaks: AudioPeak[] },
  ) => {
    setPrimaryUrl(primary.url);
    setSecondaryUrl(secondary.url);
    setSecondaryLabel("Caméra ami (démo)");
    setDuration(primary.duration);
    setProjectId(`proj-${Date.now()}`);
    setProjectTitle("Session multi-écrans démo");
    setPeaks(primary.peaks);
    setMarkers(
      primary.peaks.map((p, idx) => ({
        id: `m-${idx}`,
        time: p.time,
        label: idx === 0 ? "Fou rire" : idx === 1 ? "Action clé" : "Réaction finale",
        source: "audio",
      })),
    );
    setClips([
      {
        id: `demo-1`,
        title: "Intro & lancement",
        reason: "Ouverture dynamique",
        start: 0.4,
        end: 3.8,
        transition: "zoom",
        angle: "main",
      },
      {
        id: `demo-2`,
        title: "Réaction en duo",
        reason: "Pic audio synchronisé",
        start: 4.5,
        end: 7.9,
        transition: "flash",
        angle: "split",
      },
      {
        id: `demo-3`,
        title: "Chute finale",
        reason: "Dernier pic d'énergie",
        start: 8.1,
        end: 11.4,
        transition: "zoom",
        angle: "secondary",
      },
    ]);
    setSubtitles([
      { id: "ds-1", start: 0.8, end: 3.3, text: "On tente le record ce soir !" },
      { id: "ds-2", start: 4.8, end: 7.4, text: "Attends, regarde son écran !" },
      { id: "ds-3", start: 8.3, end: 11.0, text: "Incroyable, personne s'y attendait !" },
    ]);
    setUnsavedChanges(true);
    const analysed = await extractWaveformAndPeaks(primary.blob);
    setWaveform(analysed.waveform);
    notify("Séquence démo multi-écrans chargée avec succès.");
  };

  const handleSaveProject = async () => {
    const summary: ProjectSummary = {
      id: projectId,
      title: projectTitle.trim() || "Sans titre",
      aspectRatio,
      style: editingStyle,
      duration: clips.reduce((acc, c) => acc + Math.max(0, c.end - c.start), 0) || duration,
      clipsCount: clips.length,
      hasSecondAngle: Boolean(secondaryUrl),
      thumbnail: "/src/assets/images/gaming_preview_thumb_1798481811019.jpg",
      updatedAt: new Date().toISOString(),
      data: {
        clips,
        subtitles,
        markers,
        subtitleSettings,
        musicSettings,
        instructions,
        colorPreset,
      },
    };

    setProjects((prev) => {
      const idx = prev.findIndex((p) => p.id === summary.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = summary;
        return next;
      }
      return [summary, ...prev];
    });

    if (authToken) {
      await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(summary),
      }).catch(() => {});
    }

    setUnsavedChanges(false);
    notify("Projet sauvegardé dans l'historique.");
  };

  const handleOpenProject = (proj: ProjectSummary) => {
    setProjectId(proj.id);
    setProjectTitle(proj.title);
    setAspectRatio(proj.aspectRatio);
    setEditingStyle(proj.style);
    if (proj.data) {
      setClips(proj.data.clips || []);
      setSubtitles(proj.data.subtitles || []);
      setMarkers(proj.data.markers || []);
      setSubtitleSettings(proj.data.subtitleSettings || DEFAULT_SUBTITLE_SETTINGS);
      setMusicSettings(proj.data.musicSettings || DEFAULT_MUSIC_SETTINGS);
      setInstructions(proj.data.instructions || "");
      setColorPreset(proj.data.colorPreset || "naturel");
    }
    setUnsavedChanges(false);
    setSection("studio");
    notify(`Projet « ${proj.title} » ouvert. Réimportez la vidéo source si nécessaire.`);
  };

  const handleDuplicateProject = (proj: ProjectSummary) => {
    const copy: ProjectSummary = {
      ...proj,
      id: `proj-${Date.now()}`,
      title: `${proj.title} (copie)`,
      updatedAt: new Date().toISOString(),
    };
    setProjects((prev) => [copy, ...prev]);
    notify("Projet dupliqué.");
  };

  const handleDeleteProject = async (id: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (authToken) {
      await fetch(`/api/projects/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    notify("Projet supprimé.");
  };

  const handleAddFriend = async (name: string, handle: string, role: string) => {
    const optimistic: FriendItem = {
      id: `fr-${Date.now()}`,
      name,
      handle: handle || `@${name.toLowerCase().replace(/\s+/g, "")}`,
      role,
      createdAt: new Date().toISOString(),
    };
    setFriends((prev) => [...prev, optimistic]);
    if (authToken) {
      try {
        const res = await fetch("/api/friends", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ name, handle, role }),
        });
        if (res.ok) {
          const data = (await res.json()) as { friend?: FriendItem };
          if (data.friend) {
            setFriends((prev) => prev.map((f) => (f.id === optimistic.id ? data.friend! : f)));
          }
        }
      } catch {
        // Keep local entry
      }
    }
    notify(`${name} ajouté à votre équipe.`);
  };

  const handleDeleteFriend = async (id: string) => {
    setFriends((prev) => prev.filter((f) => f.id !== id));
    if (authToken) {
      await fetch(`/api/friends/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
  };

  const handleExportWebm = async () => {
    if (!primaryUrl) return;
    setExportProgress({ active: true, percent: 1, label: "Préparation du rendu…" });
    try {
      const blob = await renderFinalWebm({
        primaryUrl,
        secondaryUrl,
        clips,
        subtitles,
        subtitleSettings,
        musicSettings,
        customAudioBuffer,
        aspectRatio,
        colorPreset,
        exportQuality,
        onProgress: (percent, label) => setExportProgress({ active: true, percent, label }),
      });
      const safeName = projectTitle.toLowerCase().replace(/[^a-z0-9-_]+/g, "-") || "cutia-montage";
      downloadBlob(blob, `${safeName}.webm`);
      notify("Export vidéo .webm téléchargé avec succès.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erreur pendant l'export vidéo.");
    } finally {
      window.setTimeout(() => setExportProgress({ active: false, percent: 0, label: "" }), 900);
    }
  };

  const handleExportSrt = () => {
    if (subtitles.length === 0) return;
    downloadTextFile(
      buildSrtContent(subtitles),
      `${projectTitle.toLowerCase().replace(/\s+/g, "-") || "cutia"}.srt`,
    );
    notify("Fichier .SRT téléchargé.");
  };

  const navItems: Array<{ id: NavSection; label: string }> = [
    { id: "studio", label: "Studio" },
    { id: "enregistrer", label: "Enregistrer" },
    { id: "equipe", label: "Équipe" },
    { id: "projets", label: "Projets" },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0D12] text-[#F2F4F8]">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-white/8 bg-[#0B0D12]/92 px-4 py-3.5 backdrop-blur-md sm:px-6">
        <button
          type="button"
          onClick={() => setSection("studio")}
          className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Cutia
        </button>

        <nav className="flex items-center gap-5 overflow-x-auto text-sm font-medium sm:gap-7">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                section === item.id
                  ? "border-[#FF4D4D] text-white"
                  : "border-transparent text-zinc-400 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setAccountOpen(true)}
            className="border-b-2 border-transparent py-1 text-zinc-400 transition-colors hover:text-white whitespace-nowrap shrink-0"
          >
            Compte
          </button>
        </nav>

        <button
          type="button"
          onClick={() => setIoModalOpen(true)}
          className="rounded-lg bg-[#FF4D4D] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#ff3b3b] whitespace-nowrap shrink-0"
        >
          Importer / Exporter
        </button>
      </header>

      <main className="flex-1">
        {section === "studio" && (
          <StudioPanel
            projectTitle={projectTitle}
            onChangeTitle={(t) => {
              setProjectTitle(t);
              setUnsavedChanges(true);
            }}
            aspectRatio={aspectRatio}
            onChangeAspectRatio={(r) => {
              setAspectRatio(r);
              setUnsavedChanges(true);
            }}
            editingStyle={editingStyle}
            onChangeEditingStyle={(s) => {
              setEditingStyle(s);
              setUnsavedChanges(true);
            }}
            instructions={instructions}
            onChangeInstructions={(v) => {
              setInstructions(v);
              setUnsavedChanges(true);
            }}
            colorPreset={colorPreset}
            onChangeColorPreset={(cp) => {
              setColorPreset(cp);
              setUnsavedChanges(true);
            }}
            primaryUrl={primaryUrl}
            secondaryUrl={secondaryUrl}
            secondaryLabel={secondaryLabel}
            duration={duration}
            waveform={waveform}
            peaks={peaks}
            markers={markers}
            clips={clips}
            subtitles={subtitles}
            subtitleSettings={subtitleSettings}
            musicSettings={musicSettings}
            customAudioBuffer={customAudioBuffer}
            unsavedChanges={unsavedChanges}
            onImportPrimary={handleImportPrimary}
            onImportSecondary={handleImportSecondary}
            onClearSecondary={() => {
              setSecondaryUrl(null);
              setUnsavedChanges(true);
              notify("2e écran retiré.");
            }}
            onSwapAngles={handleSwapAngles}
            onImportAudio={handleImportAudio}
            onLoadDemoSession={handleLoadDemoSession}
            onSetClips={(next) => {
              setClips(next);
              setUnsavedChanges(true);
            }}
            onSetSubtitles={(next) => {
              setSubtitles(next);
              setUnsavedChanges(true);
            }}
            onAddMarker={(m) => {
              setMarkers((prev) => [...prev, m]);
              setUnsavedChanges(true);
              notify("Marqueur ajouté sur la timeline.");
            }}
            onChangeSubtitleSettings={(s) => {
              setSubtitleSettings(s);
              setUnsavedChanges(true);
            }}
            onChangeMusicSettings={(m) => {
              setMusicSettings(m);
              setUnsavedChanges(true);
            }}
            onSaveProject={handleSaveProject}
            onGoToRecorder={() => setSection("enregistrer")}
            onTriggerExport={handleExportWebm}
            exportProgress={exportProgress}
          />
        )}

        {section === "enregistrer" && (
          <RecorderPanel onSendToStudio={handleSendRecordedTake} />
        )}

        {section === "equipe" && (
          <TeamPanel
            friends={friends}
            onAddFriend={handleAddFriend}
            onDeleteFriend={handleDeleteFriend}
            onUseBackupAsSecondAngle={(url, label) => {
              setSecondaryUrl(url);
              setSecondaryLabel(label);
              setUnsavedChanges(true);
              setSection("studio");
              notify(`Flux « ${label} » ajouté comme 2e angle dans le Studio.`);
            }}
          />
        )}

        {section === "projets" && (
          <ProjectsPanel
            projects={projects}
            onOpenProject={handleOpenProject}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={handleDeleteProject}
            onNewProject={() => {
              setPrimaryUrl(null);
              setSecondaryUrl(null);
              setClips([]);
              setSubtitles([]);
              setMarkers([]);
              setColorPreset("naturel");
              setProjectId(`proj-${Date.now()}`);
              setProjectTitle("Nouveau montage");
              setUnsavedChanges(false);
              setSection("studio");
            }}
          />
        )}
      </main>

      {toast && (
        <div
          role="status"
          className="cutia-enter fixed right-5 bottom-5 z-50 max-w-sm rounded-xl border border-white/15 bg-[#181C26] px-4 py-3 text-xs font-medium text-white shadow-2xl"
        >
          {toast}
        </div>
      )}

      <ImportExportModal
        open={ioModalOpen}
        onClose={() => setIoModalOpen(false)}
        hasVideo={Boolean(primaryUrl)}
        hasSubtitles={subtitles.length > 0}
        exportQuality={exportQuality}
        onChangeExportQuality={setExportQuality}
        onImportPrimary={handleImportPrimary}
        onImportSecondary={handleImportSecondary}
        onImportAudio={handleImportAudio}
        onExportSrt={handleExportSrt}
        onExportWebm={handleExportWebm}
      />

      <AccountModal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        user={user}
        authToken={authToken}
        onAuthSuccess={handleAuthSuccess}
        onLogout={handleLogout}
      />
    </div>
  );
}
