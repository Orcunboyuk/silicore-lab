import { CATALOG_MAP } from '../catalog';
import type { PlacedComponent, ProjectFile, WireConnection } from '../types/simulator';
import {
  deleteCloudProject,
  getCloudProject,
  listCloudProjects,
  loginAccount,
  registerAccount,
  saveCloudProject,
  saveStoredAuth,
  type BackendUser,
  type StoredAuthSession,
} from './backendApi';
import { fromWokwiDiagramJson } from './diagramConverter';

export const GUEST_MAX_PARTS = 10;
export const GUEST_MAX_MCUS = 1;

export type AccessGateReason = 'part_limit' | 'mcu_limit' | 'export_locked' | 'save_locked';

export interface AccessCheckResult {
  allowed: boolean;
  reason?: AccessGateReason;
}

export interface SavedUserProject {
  slug: string;
  title: string;
  mcuType: string;
  updatedAt: string;
  parts: PlacedComponent[];
  wires: WireConnection[];
  files: ProjectFile[];
  storage: 'backend' | 'local';
}

interface LocalAccountRecord {
  id: number;
  email: string;
  full_name: string;
  institution_name?: string;
  passwordHash: string;
  role: 'student' | 'instructor' | 'admin';
  institution_type: 'meb_school' | 'university' | 'individual';
}

const LOCAL_USERS_KEY = 'silicore_lab_local_users_v1';
const LOCAL_PROJECTS_KEY = 'silicore_lab_local_projects_v1';

export function getApiBaseUrl(): string {
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL;
  return envUrl?.trim() || '/backend/api';
}

export function isMcuType(type: string): boolean {
  return Boolean(CATALOG_MAP[type]?.mcu);
}

/**
 * Enforce Guest vs Member component & MCU limits.
 * Members have unlimited parts and MCUs; guests are capped at 10 parts and 1 MCU.
 */
export function checkCanAddParts(
  user: BackendUser | null,
  currentParts: PlacedComponent[],
  addingTypes: string[],
): AccessCheckResult {
  if (user) return { allowed: true };

  if (currentParts.length + addingTypes.length > GUEST_MAX_PARTS) {
    return { allowed: false, reason: 'part_limit' };
  }

  const currentMcus = currentParts.filter((p) => isMcuType(p.type)).length;
  const addingMcus = addingTypes.filter((t) => isMcuType(t)).length;
  if (addingMcus > 0 && currentMcus + addingMcus > GUEST_MAX_MCUS) {
    return { allowed: false, reason: 'mcu_limit' };
  }

  return { allowed: true };
}

/**
 * Export & project save require a free member account.
 */
export function checkCanExportOrSave(
  user: BackendUser | null,
  action: 'export' | 'save',
): AccessCheckResult {
  if (user) return { allowed: true };
  return {
    allowed: false,
    reason: action === 'export' ? 'export_locked' : 'save_locked',
  };
}

async function hashPassword(email: string, password: string): Promise<string> {
  const input = `silicore-v1:${email.toLowerCase().trim()}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash for non-WebCrypto environments (e.g. unit tests)
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv1a_${(h >>> 0).toString(16)}`;
}

function loadLocalUsers(): LocalAccountRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(LOCAL_USERS_KEY);
    return raw ? (JSON.parse(raw) as LocalAccountRecord[]) : [];
  } catch {
    return [];
  }
}

function saveLocalUsers(users: LocalAccountRecord[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
  } catch {
    // ignore quota errors
  }
}

function isBackendUnavailable(status: number, data: unknown): boolean {
  if (status === 0 || status === 404 || status === 405 || status >= 502) return true;
  // Static SPA hosts often return HTTP 200 HTML for unknown /backend/api/* routes -> parsed data is undefined
  if (status === 200 && data === undefined) return true;
  return false;
}

export async function hybridRegister(payload: {
  email: string;
  password: string;
  full_name: string;
  institution_name?: string;
}): Promise<{ ok: boolean; session?: StoredAuthSession; mode?: 'backend' | 'local'; error?: string }> {
  const email = payload.email.trim().toLowerCase();
  const fullName = payload.full_name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Geçerli bir e-posta adresi girin.' };
  }
  if (fullName.length < 2) {
    return { ok: false, error: 'Ad Soyad en az 2 karakter olmalıdır.' };
  }
  if (payload.password.length < 8) {
    return { ok: false, error: 'Şifre en az 8 karakter olmalıdır.' };
  }

  // 1. Try real PHP/MySQL backend (Türkticaret / VDS)
  const resp = await registerAccount(getApiBaseUrl(), {
    email,
    password: payload.password,
    full_name: fullName,
    institution_name: payload.institution_name?.trim() || undefined,
  });
  if (resp.ok && resp.data?.token && resp.data.user) {
    const session: StoredAuthSession = { token: resp.data.token, user: resp.data.user };
    saveStoredAuth(session);
    return { ok: true, session, mode: 'backend' };
  }
  if (!isBackendUnavailable(resp.status, resp.data)) {
    return { ok: false, error: resp.error || 'Kayıt başarısız.' };
  }

  // 2. Graceful fallback to local browser account (static GitHub Pages mode)
  const users = loadLocalUsers();
  if (users.some((u) => u.email === email)) {
    return { ok: false, error: 'Bu e-posta adresi ile zaten bir hesap var.' };
  }
  const instType: BackendUser['institution_type'] =
    email.endsWith('.k12.tr') || email.endsWith('.meb.gov.tr')
      ? 'meb_school'
      : email.endsWith('.edu.tr')
        ? 'university'
        : 'individual';
  const record: LocalAccountRecord = {
    id: Date.now(),
    email,
    full_name: fullName,
    institution_name: payload.institution_name?.trim() || undefined,
    passwordHash: await hashPassword(email, payload.password),
    role: 'student',
    institution_type: instType,
  };
  users.push(record);
  saveLocalUsers(users);

  const session: StoredAuthSession = {
    token: `local:${record.id}:${record.email}`,
    user: {
      id: record.id,
      email: record.email,
      full_name: record.full_name,
      role: record.role,
      institution_name: record.institution_name ?? null,
      institution_type: record.institution_type,
      email_verified: true,
    },
  };
  saveStoredAuth(session);
  return { ok: true, session, mode: 'local' };
}

export async function hybridLogin(
  emailRaw: string,
  password: string,
): Promise<{ ok: boolean; session?: StoredAuthSession; mode?: 'backend' | 'local'; error?: string }> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || !password) {
    return { ok: false, error: 'E-posta ve şifre gereklidir.' };
  }

  const resp = await loginAccount(getApiBaseUrl(), email, password);
  if (resp.ok && resp.data?.token && resp.data.user) {
    const session: StoredAuthSession = { token: resp.data.token, user: resp.data.user };
    saveStoredAuth(session);
    return { ok: true, session, mode: 'backend' };
  }
  if (!isBackendUnavailable(resp.status, resp.data)) {
    return { ok: false, error: resp.error || 'E-posta veya şifre hatalı.' };
  }

  const users = loadLocalUsers();
  const found = users.find((u) => u.email === email);
  const hash = await hashPassword(email, password);
  if (!found || found.passwordHash !== hash) {
    return { ok: false, error: 'E-posta veya şifre hatalı.' };
  }
  const session: StoredAuthSession = {
    token: `local:${found.id}:${found.email}`,
    user: {
      id: found.id,
      email: found.email,
      full_name: found.full_name,
      role: found.role,
      institution_name: found.institution_name ?? null,
      institution_type: found.institution_type,
      email_verified: true,
    },
  };
  saveStoredAuth(session);
  return { ok: true, session, mode: 'local' };
}

export function isLocalSession(session: StoredAuthSession | null): boolean {
  return Boolean(session?.token.startsWith('local:'));
}

function loadLocalProjectsMap(): Record<string, SavedUserProject[]> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(LOCAL_PROJECTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SavedUserProject[]>) : {};
  } catch {
    return {};
  }
}

function saveLocalProjectsMap(map: Record<string, SavedUserProject[]>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export async function listUserProjects(session: StoredAuthSession): Promise<SavedUserProject[]> {
  if (!isLocalSession(session)) {
    const resp = await listCloudProjects(getApiBaseUrl(), session.token);
    if (resp.ok && resp.data?.projects) {
      return resp.data.projects.map((p) => ({
        slug: p.slug,
        title: p.title,
        mcuType: p.mcu_type,
        updatedAt: p.updated_at,
        parts: [],
        wires: [],
        files: [],
        storage: 'backend',
      }));
    }
  }
  const map = loadLocalProjectsMap();
  return map[session.user.email] ?? [];
}

export async function saveUserProject(
  session: StoredAuthSession,
  payload: {
    title: string;
    mcuType: string;
    parts: PlacedComponent[];
    wires: WireConnection[];
    files: ProjectFile[];
  },
): Promise<{ ok: boolean; slug?: string; error?: string }> {
  const title = payload.title.trim() || 'Adsız Proje';
  const baseSlug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28) || 'proj';
  const slug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;

  if (!isLocalSession(session)) {
    const resp = await saveCloudProject(getApiBaseUrl(), session.token, {
      slug,
      title,
      mcuType: payload.mcuType,
      parts: payload.parts,
      wires: payload.wires,
      files: payload.files,
    });
    if (resp.ok && resp.data?.saved) return { ok: true, slug: resp.data.slug ?? slug };
    if (!isBackendUnavailable(resp.status, resp.data)) {
      return { ok: false, error: resp.error || 'Proje kaydedilemedi.' };
    }
  }

  const map = loadLocalProjectsMap();
  const list = map[session.user.email] ?? [];
  const entry: SavedUserProject = {
    slug,
    title,
    mcuType: payload.mcuType,
    updatedAt: new Date().toISOString(),
    parts: payload.parts,
    wires: payload.wires,
    files: payload.files,
    storage: 'local',
  };
  map[session.user.email] = [entry, ...list].slice(0, 50);
  saveLocalProjectsMap(map);
  return { ok: true, slug };
}

export async function loadUserProjectPayload(
  session: StoredAuthSession,
  proj: SavedUserProject,
): Promise<{ parts: PlacedComponent[]; wires: WireConnection[]; files: ProjectFile[] } | null> {
  if (proj.storage === 'backend' && !isLocalSession(session)) {
    const resp = await getCloudProject(getApiBaseUrl(), session.token, proj.slug);
    if (!resp.ok || !resp.data?.project) return null;
    try {
      const parsed = fromWokwiDiagramJson(resp.data.project.diagram_json);
      if (parsed.error) return null;
      const files = JSON.parse(resp.data.project.files_json) as ProjectFile[];
      return { parts: parsed.parts, wires: parsed.wires, files };
    } catch {
      return null;
    }
  }
  return { parts: proj.parts, wires: proj.wires, files: proj.files };
}

export async function deleteUserProject(session: StoredAuthSession, slug: string): Promise<void> {
  if (!isLocalSession(session)) {
    await deleteCloudProject(getApiBaseUrl(), session.token, slug);
  }
  const map = loadLocalProjectsMap();
  const list = map[session.user.email] ?? [];
  map[session.user.email] = list.filter((p) => p.slug !== slug);
  saveLocalProjectsMap(map);
}
