import type {
  AutoGraderResult,
  PlacedComponent,
  ProjectFile,
  WireConnection,
} from '../types/simulator';
import { toWokwiDiagramJson } from './diagramConverter';

export interface BackendUser {
  id: number;
  email: string;
  full_name: string;
  role: 'student' | 'instructor' | 'admin';
  institution_name?: string | null;
  institution_type: 'meb_school' | 'university' | 'individual';
  email_verified?: boolean;
}

export interface BackendClassroom {
  id: number;
  instructor_id: number;
  title: string;
  join_code: string;
  license_tier: string;
  max_students: number;
}

export interface BackendAssignment {
  id: number;
  classroom_id: number;
  title: string;
  instructions_md: string;
  starter_diagram_json: string;
  starter_files_json: string;
  autograder_scenario_json: string;
  max_score: number;
  due_at: string | null;
}

export interface BackendProjectSummary {
  id: number;
  slug: string;
  title: string;
  description?: string | null;
  mcu_type: string;
  is_public: number;
  updated_at: string;
}

export interface ApiResponse<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

const STORAGE_KEY_AUTH = 'silicore_lab_auth_v1';

export interface StoredAuthSession {
  token: string;
  user: BackendUser;
}

export function loadStoredAuth(): StoredAuthSession | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_KEY_AUTH);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
    if (!parsed?.token || !parsed?.user?.email) return null;
    return { token: parsed.token, user: parsed.user };
  } catch {
    return null;
  }
}

export function saveStoredAuth(session: StoredAuthSession | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!session) {
      window.localStorage.removeItem(STORAGE_KEY_AUTH);
    } else {
      window.localStorage.setItem(STORAGE_KEY_AUTH, JSON.stringify(session));
    }
  } catch {
    // ignore storage quota errors
  }
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '') || '/backend/api';
}

async function requestJson<T>(
  baseUrl: string,
  path: string,
  opts: { method?: string; token?: string; body?: unknown } = {},
): Promise<ApiResponse<T>> {
  const url = `${normalizeBaseUrl(baseUrl)}/${path.replace(/^\/+/, '')}`;
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (opts.token) {
    headers.Authorization = `Bearer ${opts.token}`;
  }
  try {
    const resp = await fetch(url, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await resp.text();
    let parsed: Record<string, unknown> | undefined;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : undefined;
    } catch {
      parsed = undefined;
    }
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        error: typeof parsed?.error === 'string' ? parsed.error : `HTTP ${resp.status}`,
      };
    }
    return { ok: true, status: resp.status, data: parsed as T };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function pingBackendApi(baseUrl: string): Promise<ApiResponse<{ sponsors: unknown[] }>> {
  return requestJson(baseUrl, 'sponsors.php');
}

export async function loginAccount(
  baseUrl: string,
  email: string,
  password: string,
): Promise<ApiResponse<{ token: string; user: BackendUser }>> {
  return requestJson(baseUrl, 'auth.php?action=login', {
    method: 'POST',
    body: { email, password },
  });
}

export async function registerAccount(
  baseUrl: string,
  payload: { email: string; password: string; full_name: string; institution_name?: string },
): Promise<ApiResponse<{ token: string; user: BackendUser }>> {
  return requestJson(baseUrl, 'auth.php?action=register', {
    method: 'POST',
    body: payload,
  });
}

export async function joinClassroom(
  baseUrl: string,
  token: string,
  joinCode: string,
): Promise<ApiResponse<{ joined: boolean; already_member?: boolean; classroom_id: number; title?: string }>> {
  return requestJson(baseUrl, 'classrooms.php?action=join', {
    method: 'POST',
    token,
    body: { join_code: joinCode },
  });
}

export async function listClassrooms(
  baseUrl: string,
  token: string,
): Promise<ApiResponse<{ classrooms: BackendClassroom[] }>> {
  return requestJson(baseUrl, 'classrooms.php', { token });
}

export async function listAssignments(
  baseUrl: string,
  token: string,
  classroomId: number,
): Promise<ApiResponse<{ assignments: BackendAssignment[] }>> {
  return requestJson(baseUrl, `assignments.php?classroom_id=${encodeURIComponent(String(classroomId))}`, {
    token,
  });
}

export async function submitAssignmentResult(
  baseUrl: string,
  token: string,
  payload: {
    assignmentId: number;
    parts: PlacedComponent[];
    wires: WireConnection[];
    files: ProjectFile[];
    result: AutoGraderResult;
  },
): Promise<ApiResponse<{ submitted: boolean; score: number; max_score: number; passed: boolean }>> {
  return requestJson(baseUrl, 'classrooms.php?action=submit', {
    method: 'POST',
    token,
    body: {
      assignment_id: payload.assignmentId,
      diagram: toWokwiDiagramJson(payload.parts, payload.wires),
      files: payload.files,
      autograder_result: payload.result,
    },
  });
}

export async function saveCloudProject(
  baseUrl: string,
  token: string,
  payload: {
    slug?: string;
    title: string;
    description?: string;
    mcuType: string;
    parts: PlacedComponent[];
    wires: WireConnection[];
    files: ProjectFile[];
    isPublic?: boolean;
  },
): Promise<ApiResponse<{ slug: string; saved: boolean }>> {
  return requestJson(baseUrl, 'projects.php', {
    method: 'POST',
    token,
    body: {
      slug: payload.slug,
      title: payload.title,
      description: payload.description,
      mcu_type: payload.mcuType,
      diagram: toWokwiDiagramJson(payload.parts, payload.wires),
      files: payload.files,
      is_public: payload.isPublic ? 1 : 0,
    },
  });
}

export async function listCloudProjects(
  baseUrl: string,
  token: string,
): Promise<ApiResponse<{ projects: BackendProjectSummary[] }>> {
  return requestJson(baseUrl, 'projects.php', { token });
}

export async function getCloudProject(
  baseUrl: string,
  token: string,
  slug: string,
): Promise<
  ApiResponse<{
    project: BackendProjectSummary & {
      diagram_json: string;
      files_json: string;
    };
  }>
> {
  return requestJson(baseUrl, `projects.php?slug=${encodeURIComponent(slug)}`, { token });
}

export async function deleteCloudProject(
  baseUrl: string,
  token: string,
  slug: string,
): Promise<ApiResponse<{ deleted: boolean }>> {
  return requestJson(baseUrl, `projects.php?slug=${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    token,
  });
}
