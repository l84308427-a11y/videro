import { useMemo, useState } from "react";
import { Search, Trash2, Copy, FolderOpen, Plus } from "lucide-react";
import type { AspectRatio, ProjectSummary } from "../types/cutia";
import { formatRelativeDate, formatTime } from "../utils/format";

interface ProjectsPanelProps {
  projects: ProjectSummary[];
  onOpenProject: (project: ProjectSummary) => void;
  onDuplicateProject: (project: ProjectSummary) => void;
  onDeleteProject: (id: string) => void;
  onNewProject: () => void;
}

const STYLE_LABELS: Record<ProjectSummary["style"], string> = {
  drole: "Drôle",
  action: "Action",
  dynamique: "Dynamique",
  equilibre: "Équilibré",
};

export function ProjectsPanel({
  projects,
  onOpenProject,
  onDuplicateProject,
  onDeleteProject,
  onNewProject,
}: ProjectsPanelProps) {
  const [query, setQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState<"all" | AspectRatio>("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      const matchesFormat = formatFilter === "all" || p.aspectRatio === formatFilter;
      const matchesQuery = !q || p.title.toLowerCase().includes(q);
      return matchesFormat && matchesQuery;
    });
  }, [projects, query, formatFilter]);

  const totalDuration = useMemo(
    () => projects.reduce((acc, p) => acc + (p.duration || 0), 0),
    [projects],
  );
  const multiAngleCount = useMemo(
    () => projects.filter((p) => p.hasSecondAngle).length,
    [projects],
  );

  return (
    <div className="cutia-enter mx-auto w-full max-w-[1380px] space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-white">Projets enregistrés</h1>
          <p className="mt-1 text-sm text-zinc-400">
            <span className="tabular-nums">{projects.length}</span> projet(s)
            {" · "}
            <span className="font-mono tabular-nums">{formatTime(totalDuration)}</span> montés
            {" · "}
            <span className="tabular-nums">{multiAngleCount}</span> multi-écrans
          </p>
        </div>
        <button
          type="button"
          onClick={onNewProject}
          className="inline-flex items-center gap-2 rounded-xl bg-[#FF4D4D] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#ff3b3b] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Nouveau montage
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un projet…"
            className="w-full rounded-xl border border-white/10 bg-[#12151D] py-2.5 pr-3 pl-9 text-sm text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 rounded-xl bg-[#12151D] p-1">
          {(
            [
              { id: "all", label: "Tous" },
              { id: "16:9", label: "16:9 YouTube" },
              { id: "9:16", label: "9:16 TikTok / Shorts" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFormatFilter(f.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                formatFilter === f.id ? "bg-[#1E2433] text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#12151D] p-12 text-center">
          <FolderOpen className="mx-auto h-9 w-9 text-zinc-500" />
          <p className="mt-3 text-sm font-medium text-white">Aucun projet trouvé</p>
          <p className="mt-1 text-xs text-zinc-400">
            Sauvegardez un montage dans le Studio ou démarrez un nouvel enregistrement.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((project) => (
            <article
              key={project.id}
              className="group overflow-hidden rounded-2xl border border-white/10 bg-[#12151D] transition-colors hover:border-white/20"
            >
              <button
                type="button"
                onClick={() => onOpenProject(project)}
                className="relative block aspect-video w-full overflow-hidden bg-[#0B0D12] text-left"
              >
                <img
                  src={project.thumbnail || "/src/assets/images/gaming_preview_thumb_1798481811019.jpg"}
                  alt={project.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                <span className="absolute right-3 bottom-3 font-mono text-xs font-medium tabular-nums text-white">
                  {formatTime(project.duration)}
                </span>
              </button>

              <div className="p-4">
                <h3 className="truncate text-base font-semibold text-white">{project.title}</h3>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-zinc-400">
                  <span>{project.aspectRatio}</span>
                  <span aria-hidden="true">·</span>
                  <span>{STYLE_LABELS[project.style]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{project.clipsCount} clips</span>
                  {project.hasSecondAngle && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Multi-écrans</span>
                    </>
                  )}
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-white/8 pt-3">
                  <span className="text-[11px] text-zinc-500">
                    {formatRelativeDate(project.updatedAt)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onDuplicateProject(project)}
                      title="Dupliquer"
                      className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(project.id)}
                      title="Supprimer"
                      className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProject(project)}
                      className="ml-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#FF4D4D]"
                    >
                      Ouvrir
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
