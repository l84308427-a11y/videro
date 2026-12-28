import "dotenv/config";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import express from "express";
import type { Request, Response, NextFunction } from "express";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI } from "@google/genai";

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";
const IS_PROD = process.env.NODE_ENV === "production";

// Safe path confinement for runtime JSON persistence
const DATA_DIR = path.resolve(process.cwd(), ".cutia-data");
const DATA_FILE = path.resolve(DATA_DIR, "store.json");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

interface StoredUser {
  id: string;
  name: string;
  email: string;
  profileCode: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface StoredFriend {
  id: string;
  userId: string;
  name: string;
  handle: string;
  role: string;
  createdAt: string;
}

interface StoredProject {
  id: string;
  userId: string;
  title: string;
  aspectRatio: "16:9" | "9:16";
  style: "drole" | "action" | "dynamique" | "equilibre";
  duration: number;
  clipsCount: number;
  hasSecondAngle: boolean;
  thumbnail: string;
  updatedAt: string;
  data?: Record<string, unknown>;
}

interface DataStore {
  users: StoredUser[];
  friends: StoredFriend[];
  projects: StoredProject[];
}

function loadStore(): DataStore {
  try {
    if (DATA_FILE.startsWith(DATA_DIR + path.sep) && fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, "utf-8");
      const parsed = JSON.parse(raw) as Partial<DataStore>;
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        friends: Array.isArray(parsed.friends) ? parsed.friends : [],
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      };
    }
  } catch {
    // Recover gracefully with clean empty store
  }
  return { users: [], friends: [], projects: [] };
}

function saveStore(store: DataStore): void {
  try {
    if (!DATA_FILE.startsWith(DATA_DIR + path.sep)) return;
    fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), "utf-8");
  } catch {
    // Non-fatal persistence error in read-only sandboxes
  }
}

const store = loadStore();
const sessions = new Map<string, string>(); // token -> userId

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), "hex");
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function generateProfileCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "CUT-";
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

function sanitizeUser(u: StoredUser) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    profileCode: u.profileCode,
    createdAt: u.createdAt,
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function getPublicBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl) && !envUrl.includes("MY_APP_URL")) {
    return envUrl.replace(/\/+$/, "");
  }
  const forwardedProto = req.headers["x-forwarded-proto"];
  const proto =
    typeof forwardedProto === "string" && (forwardedProto === "https" || forwardedProto === "http")
      ? forwardedProto
      : req.protocol === "https"
        ? "https"
        : "http";
  const hostHeader = req.headers["x-forwarded-host"] || req.headers.host;
  const safeHost =
    typeof hostHeader === "string" && /^[a-zA-Z0-9.:-]+$/.test(hostHeader)
      ? hostHeader
      : `localhost:${PORT}`;
  return `${proto}://${safeHost}`;
}

interface AuthRequest extends Request {
  userId?: string;
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentification requise." });
    return;
  }
  const token = header.slice(7).trim();
  const userId = sessions.get(token);
  if (!userId) {
    res.status(401).json({ error: "Session expirée. Veuillez vous reconnecter." });
    return;
  }
  req.userId = userId;
  next();
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "18mb" }));

// --- Health & public URL config ---
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, aiConfigured: Boolean(getGeminiClient()) });
});

app.get("/api/config/public-url", (req, res) => {
  const baseUrl = getPublicBaseUrl(req);
  const envConfigured = Boolean(
    process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL) && !process.env.APP_URL.includes("MY_APP_URL"),
  );
  const isLocal = baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1");
  res.json({
    publicUrl: baseUrl,
    envConfigured,
    isLocal,
    googleOAuthAvailable: false,
  });
});

// --- Accounts & Auth ---
app.post("/api/auth/register", (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  if (!name || name.length < 2 || name.length > 60) {
    res.status(400).json({ error: "Indiquez un nom valide (2 à 60 caractères)." });
    return;
  }
  if (password.length < 4 || password.length > 128) {
    res.status(400).json({ error: "Le mot de passe doit contenir au moins 4 caractères." });
    return;
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: "Adresse e-mail invalide." });
    return;
  }
  if (email && store.users.some((u) => u.email === email)) {
    res.status(409).json({ error: "Un compte existe déjà avec cette adresse e-mail." });
    return;
  }

  let profileCode = generateProfileCode();
  while (store.users.some((u) => u.profileCode === profileCode)) {
    profileCode = generateProfileCode();
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const user: StoredUser = {
    id: crypto.randomUUID(),
    name,
    email,
    profileCode,
    salt,
    passwordHash: hashPassword(password, salt),
    createdAt: new Date().toISOString(),
  };

  store.users.push(user);
  saveStore(store);

  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, user.id);

  res.status(201).json({ token, user: sanitizeUser(user) });
});

app.post("/api/auth/login", (req, res) => {
  const identifier =
    typeof req.body?.identifier === "string" ? req.body.identifier.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  if (!identifier || !password) {
    res.status(400).json({ error: "Identifiant et mot de passe requis." });
    return;
  }

  const user = store.users.find(
    (u) =>
      (u.email && u.email === identifier) ||
      u.name.toLowerCase() === identifier ||
      u.profileCode.toLowerCase() === identifier,
  );

  if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
    res.status(401).json({ error: "Identifiant ou mot de passe incorrect." });
    return;
  }

  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, user.id);
  res.json({ token, user: sanitizeUser(user) });
});

app.post("/api/auth/code-login", (req, res) => {
  const code = typeof req.body?.profileCode === "string" ? req.body.profileCode.trim().toUpperCase() : "";
  if (!/^CUT-[A-Z0-9]{6}$/.test(code)) {
    res.status(400).json({ error: "Format du code invalide (ex. CUT-4K8M2P)." });
    return;
  }
  const user = store.users.find((u) => u.profileCode === code);
  if (!user) {
    res.status(404).json({ error: "Aucun profil trouvé pour ce code." });
    return;
  }
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, user.id);
  res.json({ token, user: sanitizeUser(user) });
});

app.get("/api/auth/me", requireAuth, (req: AuthRequest, res) => {
  const user = store.users.find((u) => u.id === req.userId);
  if (!user) {
    res.status(404).json({ error: "Profil introuvable." });
    return;
  }
  res.json({ user: sanitizeUser(user) });
});

app.post("/api/auth/logout", requireAuth, (req: AuthRequest, res) => {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) {
    sessions.delete(header.slice(7).trim());
  }
  res.json({ ok: true });
});

// --- Synced Projects ---
app.get("/api/projects", requireAuth, (req: AuthRequest, res) => {
  const list = store.projects
    .filter((p) => p.userId === req.userId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ projects: list });
});

app.post("/api/projects", requireAuth, (req: AuthRequest, res) => {
  const body = req.body;
  const title = typeof body?.title === "string" ? body.title.trim().slice(0, 120) : "";
  if (!title) {
    res.status(400).json({ error: "Titre du projet requis." });
    return;
  }
  const id = typeof body?.id === "string" && body.id.length <= 80 ? body.id : crypto.randomUUID();
  const aspectRatio = body?.aspectRatio === "9:16" ? "9:16" : "16:9";
  const validStyles = ["drole", "action", "dynamique", "equilibre"] as const;
  const style = validStyles.includes(body?.style) ? body.style : "dynamique";
  const duration = Number.isFinite(Number(body?.duration)) ? Math.max(0, Number(body.duration)) : 0;
  const clipsCount = Number.isFinite(Number(body?.clipsCount))
    ? Math.max(0, Math.floor(Number(body.clipsCount)))
    : 0;
  const hasSecondAngle = Boolean(body?.hasSecondAngle);
  const thumbnail =
    typeof body?.thumbnail === "string" &&
    (body.thumbnail.startsWith("/") || body.thumbnail.startsWith("https://"))
      ? body.thumbnail.slice(0, 300)
      : "/src/assets/images/gaming_preview_thumb_1798481811019.jpg";

  const project: StoredProject = {
    id,
    userId: req.userId!,
    title,
    aspectRatio,
    style,
    duration,
    clipsCount,
    hasSecondAngle,
    thumbnail,
    updatedAt: new Date().toISOString(),
    data: typeof body?.data === "object" && body.data !== null ? body.data : undefined,
  };

  const existingIndex = store.projects.findIndex(
    (p) => p.id === id && p.userId === req.userId,
  );
  if (existingIndex >= 0) {
    store.projects[existingIndex] = project;
  } else {
    store.projects.push(project);
  }
  saveStore(store);
  res.json({ project });
});

app.delete("/api/projects/:id", requireAuth, (req: AuthRequest, res) => {
  const id = req.params.id;
  const before = store.projects.length;
  store.projects = store.projects.filter((p) => !(p.id === id && p.userId === req.userId));
  if (store.projects.length !== before) {
    saveStore(store);
  }
  res.json({ ok: true });
});

// --- Synced Friends ---
app.get("/api/friends", requireAuth, (req: AuthRequest, res) => {
  const list = store.friends
    .filter((f) => f.userId === req.userId)
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  res.json({ friends: list });
});

app.post("/api/friends", requireAuth, (req: AuthRequest, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 60) : "";
  const handle = typeof req.body?.handle === "string" ? req.body.handle.trim().slice(0, 60) : "";
  const role = typeof req.body?.role === "string" ? req.body.role.trim().slice(0, 40) : "Coéquipier";

  if (!name) {
    res.status(400).json({ error: "Le nom de l'ami est requis." });
    return;
  }

  const friend: StoredFriend = {
    id: crypto.randomUUID(),
    userId: req.userId!,
    name,
    handle: handle || `@${name.toLowerCase().replace(/\s+/g, "")}`,
    role,
    createdAt: new Date().toISOString(),
  };

  store.friends.push(friend);
  saveStore(store);
  res.status(201).json({ friend });
});

app.delete("/api/friends/:id", requireAuth, (req: AuthRequest, res) => {
  const id = req.params.id;
  store.friends = store.friends.filter((f) => !(f.id === id && f.userId === req.userId));
  saveStore(store);
  res.json({ ok: true });
});

// --- Gemini AI Auto-Editing Analysis ---
app.post("/api/ai/analyze", async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        "La clé d'API Gemini n'est pas configurée sur le serveur. Vérifiez Settings > Secrets.",
    });
    return;
  }

  try {
    const duration = Number(req.body?.duration);
    if (!Number.isFinite(duration) || duration <= 0.5) {
      res.status(400).json({ error: "Durée vidéo invalide." });
      return;
    }

    const style =
      typeof req.body?.style === "string" ? req.body.style.slice(0, 40) : "dynamique";
    const instructions =
      typeof req.body?.instructions === "string" ? req.body.instructions.trim().slice(0, 800) : "";
    const hasSecondAngle = Boolean(req.body?.hasSecondAngle);
    const peaks = Array.isArray(req.body?.peaks)
      ? req.body.peaks
          .slice(0, 60)
          .map((p: { time?: unknown; energy?: unknown }) => ({
            time: Number(p?.time || 0),
            energy: Number(p?.energy || 0),
          }))
          .filter((p: { time: number; energy: number }) => Number.isFinite(p.time) && Number.isFinite(p.energy))
      : [];
    const markers = Array.isArray(req.body?.markers)
      ? req.body.markers
          .slice(0, 40)
          .map((m: { time?: unknown; label?: unknown }) => ({
            time: Number(m?.time || 0),
            label: typeof m?.label === "string" ? m.label.slice(0, 80) : "Moment fort",
          }))
      : [];

    const frames = Array.isArray(req.body?.frames) ? req.body.frames.slice(0, 6) : [];

    const styleGuide: Record<string, string> = {
      drole: "Priorise les rires, réactions spontanées, échecs comiques et moments de complicité. Cuts rythmés et transitions zoom punch.",
      action: "Priorise l'intensité, les pics d'énergie, les retournements et les actions décisives. Cuts nerveux et courts.",
      dynamique: "Rythme soutenu pour TikTok, Reels et YouTube Shorts. Enlève tous les temps morts dès le début.",
      equilibre: "Garde la tension narrative avec une respiration claire entre chaque moment fort. Format YouTube fluide.",
    };

    const promptText = `Tu es le monteur vidéo IA expert de Cutia. Analyse cette vidéo en français.
Durée totale : ${duration.toFixed(1)} secondes.
Style de montage choisi : ${style} (${styleGuide[style] || styleGuide.dynamique}).
Consignes libres du créateur : ${instructions || "Aucune consigne supplémentaire."}
Deuxième angle vidéo disponible (écran ami ou caméra téléphone) : ${hasSecondAngle ? "OUI" : "NON"}.
Pics audio détectés (en secondes, intensité 0 à 1) : ${JSON.stringify(peaks)}.
Marqueurs manuels posés pendant l'enregistrement : ${JSON.stringify(markers)}.

Tâche :
1. Sélectionne entre 3 et 7 moments forts pertinents entre 0 et ${duration.toFixed(1)}s, en supprimant les temps morts.
2. Chaque clip doit avoir un début (start) et une fin (end) réalistes avec end > start + 1.5 et end <= ${duration.toFixed(1)}.
3. Donne un titre court et naturel en français, une brève raison en français, une transition ("cut", "zoom", ou "flash"), et un angle caméra ("main", "secondary", ou "split"). Si hasSecondAngle est NON, utilise uniquement "main".
4. Propose un court résumé de la stratégie de montage en français.`;

    const contentBlocks: Array<
      | { type: "text"; text: string }
      | { type: "image"; mime_type: string; data: string }
    > = [];

    for (const frame of frames) {
      if (
        typeof frame?.data === "string" &&
        frame.data.length > 50 &&
        frame.data.length < 1_500_000 &&
        (frame.mimeType === "image/jpeg" || frame.mimeType === "image/png")
      ) {
        contentBlocks.push({
          type: "image",
          mime_type: frame.mimeType,
          data: frame.data,
        });
      }
    }

    contentBlocks.push({ type: "text", text: promptText });

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: contentBlocks,
      system_instruction:
        "Tu réponds exclusivement en français, au format JSON strict conforme au schéma demandé. N'invente jamais de timestamps hors de la durée vidéo.",
      generation_config: { thinking_level: "low" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            summary: { type: "string", description: "Résumé court de la stratégie de montage en français." },
            clips: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  reason: { type: "string" },
                  start: { type: "number" },
                  end: { type: "number" },
                  transition: { type: "string", enum: ["cut", "zoom", "flash"] },
                  angle: { type: "string", enum: ["main", "secondary", "split"] },
                },
                required: ["title", "reason", "start", "end", "transition", "angle"],
              },
            },
          },
          required: ["summary", "clips"],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || "{}";
    const parsed = JSON.parse(rawText) as {
      summary?: string;
      clips?: Array<{
        title?: string;
        reason?: string;
        start?: number;
        end?: number;
        transition?: string;
        angle?: string;
      }>;
    };

    const sanitizedClips = (Array.isArray(parsed.clips) ? parsed.clips : [])
      .map((c, idx) => {
        const start = Math.max(0, Math.min(duration - 1, Number(c.start || 0)));
        const end = Math.max(start + 1.5, Math.min(duration, Number(c.end || start + 4)));
        const transition =
          c.transition === "zoom" || c.transition === "flash" ? c.transition : "cut";
        const angle =
          !hasSecondAngle
            ? "main"
            : c.angle === "secondary" || c.angle === "split"
              ? c.angle
              : "main";
        return {
          id: `clip-${Date.now()}-${idx}`,
          title: typeof c.title === "string" && c.title.trim() ? c.title.trim() : `Moment fort ${idx + 1}`,
          reason: typeof c.reason === "string" ? c.reason.trim() : "",
          start: Number(start.toFixed(2)),
          end: Number(end.toFixed(2)),
          transition,
          angle,
        };
      })
      .sort((a, b) => a.start - b.start);

    res.json({
      summary: typeof parsed.summary === "string" ? parsed.summary : "Montage généré à partir des temps forts détectés.",
      clips: sanitizedClips,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lors de l'analyse IA.";
    console.error("AI analyze error:", message);
    res.status(500).json({ error: message });
  }
});

// --- Gemini AI French Subtitles ---
app.post("/api/ai/subtitles", async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        "La clé d'API Gemini n'est pas configurée sur le serveur. Vérifiez Settings > Secrets.",
    });
    return;
  }

  try {
    const duration = Number(req.body?.duration);
    if (!Number.isFinite(duration) || duration <= 0.5) {
      res.status(400).json({ error: "Durée vidéo invalide." });
      return;
    }

    const style = typeof req.body?.style === "string" ? req.body.style.slice(0, 40) : "dynamique";
    const clips = Array.isArray(req.body?.clips) ? req.body.clips.slice(0, 20) : [];
    const transcriptHint =
      typeof req.body?.transcriptHint === "string" ? req.body.transcriptHint.trim().slice(0, 2000) : "";
    const frames = Array.isArray(req.body?.frames) ? req.body.frames.slice(0, 4) : [];

    const contentBlocks: Array<
      | { type: "text"; text: string }
      | { type: "image"; mime_type: string; data: string }
    > = [];

    for (const frame of frames) {
      if (
        typeof frame?.data === "string" &&
        frame.data.length > 50 &&
        frame.data.length < 1_500_000 &&
        (frame.mimeType === "image/jpeg" || frame.mimeType === "image/png")
      ) {
        contentBlocks.push({
          type: "image",
          mime_type: frame.mimeType,
          data: frame.data,
        });
      }
    }

    contentBlocks.push({
      type: "text",
      text: `Génère des sous-titres courts, punchy et 100% en français pour une vidéo de ${duration.toFixed(1)} secondes (style : ${style}).
Segments de montage actuels : ${JSON.stringify(clips)}.
Notes ou paroles indiquées par l'utilisateur : ${transcriptHint || "Aucune transcription fournie : propose des légendes dynamiques adaptées à l'action visuelle et aux moments forts."}.
Règles :
- 4 à 12 lignes maximum, courtes (3 à 7 mots par ligne pour rester lisibles en 9:16 et 16:9).
- Timestamps strictement entre 0 et ${duration.toFixed(1)}s, end > start + 0.8.`,
    });

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: contentBlocks,
      system_instruction: "Tu produis uniquement un JSON strict de sous-titres français naturels et lisibles.",
      generation_config: { thinking_level: "low" },
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "array",
          items: {
            type: "object",
            properties: {
              start: { type: "number" },
              end: { type: "number" },
              text: { type: "string" },
            },
            required: ["start", "end", "text"],
          },
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || "[]") as Array<{
      start?: number;
      end?: number;
      text?: string;
    }>;

    const subtitles = (Array.isArray(parsed) ? parsed : [])
      .map((s, idx) => {
        const start = Math.max(0, Math.min(duration - 0.8, Number(s.start || 0)));
        const end = Math.max(start + 0.8, Math.min(duration, Number(s.end || start + 2.2)));
        return {
          id: `sub-${Date.now()}-${idx}`,
          start: Number(start.toFixed(2)),
          end: Number(end.toFixed(2)),
          text: typeof s.text === "string" ? s.text.trim() : "",
        };
      })
      .filter((s) => s.text.length > 0)
      .sort((a, b) => a.start - b.start);

    res.json({ subtitles });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lors de la génération des sous-titres.";
    console.error("AI subtitles error:", message);
    res.status(500).json({ error: message });
  }
});

// --- WebSocket Signaling for Live Rooms (Phone Cam & Friend Screen) ---
interface RoomPeer {
  id: string;
  name: string;
  role: "host" | "phone-cam" | "friend-screen";
  ws: WebSocket;
  joinedAt: string;
}

const rooms = new Map<string, Map<string, RoomPeer>>();

app.get("/api/rooms/:roomId", (req, res) => {
  const roomId = String(req.params.roomId || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12);
  const room = rooms.get(roomId);
  if (!room) {
    res.json({ roomId, peers: [] });
    return;
  }
  const peers = Array.from(room.values()).map((p) => ({
    id: p.id,
    name: p.name,
    role: p.role,
    joinedAt: p.joinedAt,
  }));
  res.json({ roomId, peers });
});

// --- HTTP Server + Vite middleware / Static dist ---
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 256 * 1024 });

function broadcastRoomState(roomId: string): void {
  const room = rooms.get(roomId);
  if (!room) return;
  const peers = Array.from(room.values()).map((p) => ({
    id: p.id,
    name: p.name,
    role: p.role,
    joinedAt: p.joinedAt,
  }));
  const payload = JSON.stringify({ type: "room:state", roomId, peers });
  for (const peer of room.values()) {
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(payload);
    }
  }
}

wss.on("connection", (ws) => {
  let activeRoomId = "";
  let peerId = "";

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        type?: string;
        roomId?: string;
        peerId?: string;
        targetId?: string;
        name?: string;
        role?: string;
        sdp?: unknown;
        candidate?: unknown;
        label?: string;
      };

      if (msg.type === "join") {
        const roomId = String(msg.roomId || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12);
        if (!roomId) return;
        activeRoomId = roomId;
        peerId =
          typeof msg.peerId === "string" && /^[a-zA-Z0-9_-]{3,40}$/.test(msg.peerId)
            ? msg.peerId
            : crypto.randomUUID().slice(0, 12);
        const role: RoomPeer["role"] =
          msg.role === "phone-cam" || msg.role === "friend-screen" ? msg.role : "host";
        const name =
          typeof msg.name === "string" && msg.name.trim()
            ? msg.name.trim().slice(0, 40)
            : role === "phone-cam"
              ? "Caméra téléphone"
              : role === "friend-screen"
                ? "Écran ami"
                : "Studio PC";

        if (!rooms.has(roomId)) {
          rooms.set(roomId, new Map());
        }
        const room = rooms.get(roomId)!;
        const alreadyExisted = room.has(peerId);
        room.set(peerId, { id: peerId, name, role, ws, joinedAt: new Date().toISOString() });

        ws.send(JSON.stringify({ type: "joined", roomId, peerId, role, name }));

        if (!alreadyExisted) {
          const joinedPayload = JSON.stringify({
            type: "peer:joined",
            peer: { id: peerId, name, role, joinedAt: new Date().toISOString() },
          });
          for (const [otherId, other] of room.entries()) {
            if (otherId !== peerId && other.ws.readyState === WebSocket.OPEN) {
              other.ws.send(joinedPayload);
            }
          }
        }
        broadcastRoomState(roomId);
        return;
      }

      if (!activeRoomId || !peerId) return;
      const room = rooms.get(activeRoomId);
      if (!room) return;

      if (msg.type === "webrtc:offer" || msg.type === "webrtc:answer" || msg.type === "webrtc:ice") {
        const targetId = typeof msg.targetId === "string" ? msg.targetId : "";
        const target = room.get(targetId);
        if (target && target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(
            JSON.stringify({
              type: msg.type,
              fromId: peerId,
              sdp: msg.sdp,
              candidate: msg.candidate,
            }),
          );
        }
        return;
      }

      if (msg.type === "room:marker") {
        const markerPayload = JSON.stringify({
          type: "room:marker",
          fromId: peerId,
          label: typeof msg.label === "string" ? msg.label.slice(0, 80) : "Moment fort",
          timestamp: Date.now(),
        });
        for (const peer of room.values()) {
          if (peer.ws.readyState === WebSocket.OPEN) {
            peer.ws.send(markerPayload);
          }
        }
      }
    } catch {
      // Ignore malformed signaling packets
    }
  });

  ws.on("close", () => {
    if (!activeRoomId || !peerId) return;
    const room = rooms.get(activeRoomId);
    if (!room) return;
    room.delete(peerId);
    const leftPayload = JSON.stringify({ type: "peer:left", peerId });
    for (const peer of room.values()) {
      if (peer.ws.readyState === WebSocket.OPEN) {
        peer.ws.send(leftPayload);
      }
    }
    if (room.size === 0) {
      rooms.delete(activeRoomId);
    } else {
      broadcastRoomState(activeRoomId);
    }
  });
});

async function start(): Promise<void> {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.resolve(distDir, "index.html"));
    });
  }

  server.listen(PORT, HOST, () => {
    console.log(`Cutia serveur actif sur http://${HOST}:${PORT}`);
  });
}

start().catch((err) => {
  console.error("Impossible de démarrer Cutia :", err);
  process.exit(1);
});
