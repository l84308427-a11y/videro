import { X, Upload, Film, Users, Music, FileText, Download } from "lucide-react";
import type { ExportQuality } from "../types/cutia";

interface ImportExportModalProps {
  open: boolean;
  onClose: () => void;
  hasVideo: boolean;
  hasSubtitles: boolean;
  exportQuality: ExportQuality;
  onChangeExportQuality: (q: ExportQuality) => void;
  onImportPrimary: (file: File) => void;
  onImportSecondary: (file: File) => void;
  onImportAudio: (file: File) => void;
  onExportSrt: () => void;
  onExportWebm: () => void;
}

export function ImportExportModal({
  open,
  onClose,
  hasVideo,
  hasSubtitles,
  exportQuality,
  onChangeExportQuality,
  onImportPrimary,
  onImportSecondary,
  onImportAudio,
  onExportSrt,
  onExportWebm,
}: ImportExportModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="cutia-enter w-full max-w-xl rounded-2xl border border-white/10 bg-[#12151D] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 className="text-xl font-semibold text-white">Importer / Exporter</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Ajoutez vos médias multi-angles ou téléchargez votre montage final.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-2 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid gap-6 sm:grid-cols-2">
          {/* Import column */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Upload className="h-4 w-4 text-[#FF4D4D]" />
              Importer des médias
            </h3>

            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-[#181C26] p-3.5 transition-colors hover:border-white/25">
              <Film className="h-5 w-5 shrink-0 text-zinc-300" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-white">Vidéo principale</div>
                <div className="text-xs text-zinc-400">MP4, WebM, MOV</div>
              </div>
              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onImportPrimary(f);
                    onClose();
                  }
                }}
              />
            </label>

            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-[#181C26] p-3.5 transition-colors hover:border-white/25">
              <Users className="h-5 w-5 shrink-0 text-zinc-300" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-white">2e écran / Ami</div>
                <div className="text-xs text-zinc-400">Caméra téléphone ou écran</div>
              </div>
              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onImportSecondary(f);
                    onClose();
                  }
                }}
              />
            </label>

            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-[#181C26] p-3.5 transition-colors hover:border-white/25">
              <Music className="h-5 w-5 shrink-0 text-zinc-300" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-white">Piste audio / Musique</div>
                <div className="text-xs text-zinc-400">MP3, WAV ou vidéo (audio seul)</div>
              </div>
              <input
                type="file"
                accept="audio/*,video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onImportAudio(f);
                    onClose();
                  }
                }}
              />
            </label>
          </div>

          {/* Export column */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Download className="h-4 w-4 text-emerald-400" />
              Exporter le projet
            </h3>

            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0B0D12] p-1">
              <button
                type="button"
                onClick={() => onChangeExportQuality("standard")}
                className={`rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
                  exportQuality === "standard" ? "bg-[#1D2230] text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                Standard (3,5 Mbps)
              </button>
              <button
                type="button"
                onClick={() => onChangeExportQuality("hq")}
                className={`rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
                  exportQuality === "hq" ? "bg-[#1D2230] text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                Haute qualité (6 Mbps)
              </button>
            </div>

            <button
              type="button"
              disabled={!hasVideo}
              onClick={() => {
                onExportWebm();
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl bg-[#FF4D4D] p-3.5 text-left transition-colors hover:bg-[#ff3b3b] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Film className="h-5 w-5 shrink-0 text-white" />
              <div>
                <div className="text-sm font-semibold text-white">Vidéo finale (.webm)</div>
                <div className="text-xs text-white/80">
                  Sous-titres, filtres, transitions et musique
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={!hasSubtitles}
              onClick={() => {
                onExportSrt();
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-[#181C26] p-3.5 text-left transition-colors hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FileText className="h-5 w-5 shrink-0 text-zinc-300" />
              <div>
                <div className="text-sm font-medium text-white">Sous-titres (.SRT)</div>
                <div className="text-xs text-zinc-400">
                  Compatible YouTube, Premiere et CapCut
                </div>
              </div>
            </button>

            {!hasVideo && (
              <p className="text-xs text-zinc-500">
                Importez ou enregistrez une vidéo pour activer l'export final.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
