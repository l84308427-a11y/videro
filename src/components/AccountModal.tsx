import { useState } from "react";
import { X, Copy, Check, LogOut, KeyRound, UserPlus, LogIn } from "lucide-react";
import type { UserProfile } from "../types/cutia";

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  authToken: string | null;
  onAuthSuccess: (user: UserProfile, token: string | null) => void;
  onLogout: () => void;
}

export function AccountModal({
  open,
  onClose,
  user,
  authToken,
  onAuthSuccess,
  onLogout,
}: AccountModalProps) {
  const [tab, setTab] = useState<"register" | "login" | "code">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(user.profileCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Impossible de créer le compte.");
        return;
      }
      onAuthSuccess(data.user, data.token);
      setInfo(`Compte créé. Votre code de récupération : ${data.user.profileCode}`);
      setName("");
      setEmail("");
      setPassword("");
    } catch {
      // Graceful local fallback without blocking
      const fallback: UserProfile = {
        id: `local-${Date.now()}`,
        name: name.trim() || "Créateur",
        email: email.trim(),
        profileCode: user.profileCode,
        createdAt: new Date().toISOString(),
        isLocalOnly: true,
      };
      onAuthSuccess(fallback, null);
      setInfo("Serveur indisponible : profil mis à jour localement avec votre code unique.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Connexion refusée.");
        return;
      }
      onAuthSuccess(data.user, data.token);
      setInfo("Connexion réussie. Vos projets et amis sont synchronisés.");
      setPassword("");
    } catch {
      setError("Serveur injoignable pour le moment. Votre profil local reste actif.");
    } finally {
      setLoading(false);
    }
  };

  const handleCodeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/code-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileCode: codeInput.trim().toUpperCase() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Code introuvable.");
        return;
      }
      onAuthSuccess(data.user, data.token);
      setInfo("Profil retrouvé avec succès.");
      setCodeInput("");
    } catch {
      setError("Impossible de vérifier ce code actuellement.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleInfo = () => {
    setError("");
    setInfo(
      "La connexion Google OAuth n'est pas configurée sur cet hébergement. Utilisez un compte Cutia (nom, e-mail optionnel et mot de passe) ou votre code unique ci-dessous pour retrouver votre profil sur PC et téléphone.",
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#12151D] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 className="text-xl font-semibold text-white">Profil et synchronisation</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Retrouvez vos projets et votre équipe sur PC et téléphone.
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

        {/* Active Profile Summary */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#181C26] p-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate font-semibold text-white">{user.name}</span>
              <span className="text-xs text-zinc-400">
                {authToken ? "· Synchronisé" : "· Profil local"}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs text-zinc-400">
              <span className="font-mono tabular-nums text-zinc-200">{user.profileCode}</span>
              {user.email && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{user.email}</span>
                </>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={copyCode}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copié" : "Copier le code"}
            </button>
            {authToken && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                Déconnexion
              </button>
            )}
          </div>
        </div>

        {/* Google button */}
        <button
          type="button"
          onClick={handleGoogleInfo}
          className="mt-4 flex w-full items-center justify-center gap-2.5 rounded-xl border border-white/12 bg-white/5 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10"
        >
          <span>Continuer avec Google</span>
        </button>

        {/* Auth tabs */}
        <div className="mt-5 grid grid-cols-3 gap-1 rounded-xl bg-[#0B0D12] p-1">
          <button
            type="button"
            onClick={() => {
              setTab("register");
              setError("");
              setInfo("");
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === "register" ? "bg-[#1D2230] text-white" : "text-zinc-400 hover:text-white"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Créer un compte
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("login");
              setError("");
              setInfo("");
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === "login" ? "bg-[#1D2230] text-white" : "text-zinc-400 hover:text-white"
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Connexion
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("code");
              setError("");
              setInfo("");
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === "code" ? "bg-[#1D2230] text-white" : "text-zinc-400 hover:text-white"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Code unique
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}
        {info && (
          <div className="mt-3 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-zinc-200">
            {info}
          </div>
        )}

        {tab === "register" && (
          <form onSubmit={handleRegister} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300">Nom / pseudo</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex. Lucas Gaming"
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Adresse e-mail (optionnelle)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="vous@exemple.fr"
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300">Mot de passe</label>
              <input
                type="password"
                required
                minLength={4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Au moins 4 caractères"
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#FF4D4D] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#ff3b3b] disabled:opacity-60"
            >
              {loading ? "Création en cours…" : "Créer mon compte Cutia"}
            </button>
          </form>
        )}

        {tab === "login" && (
          <form onSubmit={handleLogin} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Nom, e-mail ou code profil
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="CUT-XXXXXX ou votre e-mail"
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300">Mot de passe</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#FF4D4D] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#ff3b3b] disabled:opacity-60"
            >
              {loading ? "Connexion…" : "Se connecter"}
            </button>
          </form>
        )}

        {tab === "code" && (
          <form onSubmit={handleCodeLogin} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Code unique de profil
              </label>
              <input
                type="text"
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="CUT-4K8M2P"
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2.5 font-mono text-sm uppercase text-white placeholder-zinc-500 focus:border-[#FF4D4D] focus:outline-none"
              />
            </div>
            <p className="text-xs text-zinc-400">
              Saisissez le code affiché sur votre PC pour retrouver immédiatement vos projets sur un autre appareil.
            </p>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#FF4D4D] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#ff3b3b] disabled:opacity-60"
            >
              {loading ? "Recherche…" : "Retrouver mon profil"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
