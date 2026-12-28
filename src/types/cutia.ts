export type NavSection = "studio" | "enregistrer" | "equipe" | "projets";

export type AspectRatio = "16:9" | "9:16";

export type EditingStyle = "drole" | "action" | "dynamique" | "equilibre";

export type TransitionType = "cut" | "zoom" | "flash";

export type CameraAngle = "main" | "secondary" | "split";

export type SubtitleStyle = "tiktok" | "youtube" | "neon" | "minimal";

export type ColorPreset = "naturel" | "cinema" | "vibrant" | "contraste";

export type ExportQuality = "standard" | "hq";

export type MusicMoodId =
  | "none"
  | "phonk"
  | "trap"
  | "comedie"
  | "hyperpop"
  | "upbeat"
  | "synthwave"
  | "lofi"
  | "custom";

export interface TimelineClip {
  id: string;
  title: string;
  reason?: string;
  start: number;
  end: number;
  transition: TransitionType;
  angle: CameraAngle;
}

export interface SubtitleCue {
  id: string;
  start: number;
  end: number;
  text: string;
}

export interface HighlightMarker {
  id: string;
  time: number;
  label: string;
  source: "manual" | "audio";
}

export interface AudioPeak {
  time: number;
  energy: number;
}

export interface MusicSettings {
  mood: MusicMoodId;
  musicVolume: number; // 0..1
  originalVolume: number; // 0..1
  bpm: number; // 70..180
  customFileName?: string;
}

export interface SubtitleSettings {
  enabled: boolean;
  style: SubtitleStyle;
  size: number; // 0.7..1.6
  positionY: number; // 15..92 (% from top)
}

export interface ProjectSummary {
  id: string;
  title: string;
  aspectRatio: AspectRatio;
  style: EditingStyle;
  duration: number;
  clipsCount: number;
  hasSecondAngle: boolean;
  thumbnail: string;
  updatedAt: string;
  data?: {
    clips: TimelineClip[];
    subtitles: SubtitleCue[];
    markers: HighlightMarker[];
    subtitleSettings: SubtitleSettings;
    musicSettings: MusicSettings;
    instructions: string;
    colorPreset?: ColorPreset;
  };
}

export interface FriendItem {
  id: string;
  name: string;
  handle: string;
  role: string;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  profileCode: string;
  createdAt: string;
  isLocalOnly?: boolean;
}

export interface RoomPeerInfo {
  id: string;
  name: string;
  role: "host" | "phone-cam" | "friend-screen";
  joinedAt: string;
}

export interface RecordedTake {
  url: string;
  blob: Blob;
  duration: number;
  markers: HighlightMarker[];
  peaks: AudioPeak[];
  title: string;
}
