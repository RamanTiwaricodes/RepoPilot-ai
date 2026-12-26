import { RecentRepoEntry } from '../types/repo';

const RECENT_KEY = 'repopilot_recent_repos_v2';
const ACTIVITY_KEY = 'repopilot_activity_v21';
const SIDEBAR_KEY = 'repopilot_sidebar_collapsed_v21';
const MAX_RECENT = 8;
const MAX_ACTIVITY = 12;

export interface ActivityEvent {
  id: string;
  action: string;
  target: string;
  detail: string;
  timestamp: string;
  kind: 'analyze' | 'doc' | 'export' | 'compare' | 'inspect';
}

/**
 * Stores ONLY non-sensitive public repository history & UI preferences.
 * API keys and tokens are NEVER stored in localStorage.
 */
export function loadRecentRepos(): RecentRepoEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function saveRecentRepo(entry: RecentRepoEntry): RecentRepoEntry[] {
  const current = loadRecentRepos().filter(
    (item) => item.fullName.toLowerCase() !== entry.fullName.toLowerCase(),
  );
  const next = [entry, ...current].slice(0, MAX_RECENT);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearRecentRepos(): void {
  try {
    window.localStorage.removeItem(RECENT_KEY);
  } catch {
    // Ignore
  }
}

export function loadActivity(): ActivityEvent[] {
  try {
    const raw = window.localStorage.getItem(ACTIVITY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_ACTIVITY) : [];
  } catch {
    return [];
  }
}

export function recordActivity(event: Omit<ActivityEvent, 'id' | 'timestamp'>): ActivityEvent[] {
  const entry: ActivityEvent = {
    ...event,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
  };
  const next = [entry, ...loadActivity()].slice(0, MAX_ACTIVITY);
  try {
    window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function clearActivity(): void {
  try {
    window.localStorage.removeItem(ACTIVITY_KEY);
  } catch {
    // Ignore
  }
}

export function loadSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_KEY, String(collapsed));
  } catch {
    // Ignore
  }
}
