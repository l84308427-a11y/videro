import { useEffect, useState } from "react";
import { Radio, Flag } from "lucide-react";
import { formatTime } from "../utils/format";

interface PreviewPayload {
  type: "frame";
  imageDataUrl: string;
  audioLevel: number;
  elapsed: number;
  recording: boolean;
  paused: boolean;
  markers: Array<{ id: string; time: number; label: string }>;
}

export function SecondPreviewView() {
  const [payload, setPayload] = useState<PreviewPayload | null>(null);

  useEffect(() => {
    const channel = new BroadcastChannel("cutia-preview");
    channel.onmessage = (event) => {
      if (event.data?.type === "frame") {
        setPayload(event.data as PreviewPayload);
      }
    };
    return () => channel.close();
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0D12] text-white">
      <header className="flex items-center justify-between gap-4 border-b border-white/10 px-6 py-3.5">
        <div className="flex items-center gap-4">
          <span className="font-display text-lg font-bold tracking-tight">Cutia</span>
          <span className="text-xs text-zinc-400">Retour double écran en direct</span>
        </div>
        {payload && (
          <div className="flex items-center gap-3 text-xs">
            <span className="font-mono tabular-nums text-white">{formatTime(payload.elapsed)}</span>
            <span className="text-zinc-400">
              {payload.recording
                ? payload.paused
                  ? "En pause"
                  : "Enregistrement actif"
                : "Prévisualisation"}
            </span>
          </div>
        )}
      </header>

      <main className="flex flex-1 flex-col gap-5 p-6">
        <div className="relative flex flex-1 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#12151D]">
          {payload?.imageDataUrl ? (
            <img
              src={payload.imageDataUrl}
              alt="Retour en direct de la capture"
              className="max-h-[72vh] w-full object-contain"
            />
          ) : (
            <div className="flex flex-col items-center gap-3 p-10 text-center text-zinc-400">
              <Radio className="h-10 w-10 text-zinc-500" />
              <p className="text-sm font-medium text-white">En attente du flux principal</p>
              <p className="max-w-md text-xs text-zinc-400">
                Démarrez une capture dans l'onglet Enregistrer de Cutia : l'image, la caméra et le niveau audio s'afficheront ici instantanément.
              </p>
            </div>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-[#12151D] p-4 md:col-span-1">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Niveau audio</span>
              <span className="font-mono tabular-nums text-white">
                {Math.round((payload?.audioLevel || 0) * 100)} %
              </span>
            </div>
            <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-[#0B0D12]">
              <div
                className="h-full transition-all duration-75"
                style={{
                  width: `${Math.min(100, Math.round((payload?.audioLevel || 0) * 100))}%`,
                  backgroundColor: (payload?.audioLevel || 0) > 0.72 ? "#FF4D4D" : "#34D399",
                }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#12151D] p-4 md:col-span-2">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <Flag className="h-3.5 w-3.5 text-amber-400" />
              <span>Derniers moments forts marqués</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
              {payload?.markers && payload.markers.length > 0 ? (
                payload.markers.slice(-6).map((m) => (
                  <span key={m.id} className="text-zinc-200">
                    <span className="font-mono tabular-nums text-amber-300">
                      {formatTime(m.time)}
                    </span>{" "}
                    {m.label}
                  </span>
                ))
              ) : (
                <span className="text-zinc-500">Aucun marqueur pour le moment.</span>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
