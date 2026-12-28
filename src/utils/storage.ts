import type { FriendItem, ProjectSummary, UserProfile } from "../types/cutia";
import { generateLocalProfileCode } from "./format";

const PROJECTS_KEY = "cutia_projects_v1";
const FRIENDS_KEY = "cutia_friends_v1";
const LOCAL_PROFILE_KEY = "cutia_local_profile_v1";
const PUBLIC_URL_OVERRIDE_KEY = "cutia_public_url_override_v1";

export function loadLocalProjects(): ProjectSummary[] {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalProjects(projects: ProjectSummary[]): void {
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    // Ignore quota errors
  }
}

export function loadLocalFriends(): FriendItem[] {
  try {
    const raw = localStorage.getItem(FRIENDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalFriends(friends: FriendItem[]): void {
  try {
    localStorage.setItem(FRIENDS_KEY, JSON.stringify(friends));
  } catch {
    // Ignore quota errors
  }
}

export function getOrCreateLocalProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as UserProfile;
      if (parsed && parsed.profileCode && parsed.name) {
        return parsed;
      }
    }
  } catch {
    // Recreate fallback
  }
  const fallback: UserProfile = {
    id: `local-${Date.now()}`,
    name: "Créateur local",
    email: "",
    profileCode: generateLocalProfileCode(),
    createdAt: new Date().toISOString(),
    isLocalOnly: true,
  };
  saveLocalProfile(fallback);
  return fallback;
}

export function saveLocalProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage issues
  }
}

export function loadPublicUrlOverride(): string {
  try {
    return localStorage.getItem(PUBLIC_URL_OVERRIDE_KEY) || "";
  } catch {
    return "";
  }
}

export function savePublicUrlOverride(url: string): void {
  try {
    localStorage.setItem(PUBLIC_URL_OVERRIDE_KEY, url.trim());
  } catch {
    // Ignore
  }
}
