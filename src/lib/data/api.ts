import type { HistoryEntry, Project, ProjectSummary, UserProfile } from '@/types'
import type { Credentials, DataService } from './types'

const BASE = `${import.meta.env.BASE_URL}api/`

/** Failure reported by the PHP API; `code` is stable, `message` is meant for people. */
export class ApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

interface ApiEnvelope {
  ok: boolean
  error?: string
  code?: string
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(BASE + path, {
      credentials: 'same-origin',
      headers: init.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
      ...init,
    })
  } catch {
    throw new ApiError('Could not reach the server. Check your connection.', 0, 'offline')
  }
  const data = (await res.json().catch(() => null)) as (ApiEnvelope & T) | null
  if (!res.ok || !data?.ok) throw new ApiError(data?.error || `The server answered with an error (${res.status}).`, res.status, data?.code)
  return data
}

const post = <T>(path: string, body: unknown = {}) => request<T>(path, { method: 'POST', body: JSON.stringify(body) })

/**
 * Whether the PHP + MariaDB API (public/api) runs next to the app. Static hosts and the
 * dev server answer with HTML or the PHP source instead of the API's JSON.
 */
export async function probeApi(timeoutMs = 6000): Promise<'ready' | 'absent' | 'unreachable'> {
  try {
    const res = await fetch(`${BASE}auth.php?action=me`, { credentials: 'same-origin', signal: AbortSignal.timeout(timeoutMs) })
    const text = await res.text()
    try {
      const data = JSON.parse(text) as Partial<ApiEnvelope> | null
      if (typeof data?.ok !== 'boolean') return 'absent'
      return data.code === 'db_not_configured' ? 'absent' : 'ready'
    } catch {
      return res.status >= 500 ? 'unreachable' : 'absent'
    }
  } catch {
    return 'unreachable'
  }
}

interface ProjectRow {
  id: string
  name: string
  data: string
  thumbnail: string | null
}

/** Accounts, projects and images on the server: public/api/*.php over MariaDB. */
export class ApiDataService implements DataService {
  readonly mode = 'api' as const
  private listeners = new Set<(u: UserProfile | null) => void>()

  private emit(u: UserProfile | null) {
    for (const l of this.listeners) l(u)
  }

  async getCurrentUser() {
    try {
      return (await request<{ profile: UserProfile }>('auth.php?action=me')).profile
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null
      throw e
    }
  }

  onAuthChange(cb: (user: UserProfile | null) => void) {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }

  async signIn({ email, password }: Credentials) {
    const { profile } = await post<{ profile: UserProfile }>('auth.php?action=login', { email, password })
    this.emit(profile)
    return profile
  }

  async signUp({ email, password, displayName }: Credentials & { displayName: string }) {
    const { profile } = await post<{ profile: UserProfile }>('auth.php?action=register', { email, password, name: displayName })
    this.emit(profile)
    return profile
  }

  async signOut() {
    await post('auth.php?action=logout').catch(() => null)
    this.emit(null)
  }

  /** Name and plan only: the server keeps the export and storage counters itself. */
  async updateProfile(_userId: string, patch: Partial<UserProfile>) {
    const { displayName, plan } = patch
    return (await post<{ profile: UserProfile }>('auth.php?action=profile', { displayName, plan })).profile
  }

  async recordExport() {
    return (await post<{ profile: UserProfile }>('auth.php?action=export')).profile
  }

  async listProjects() {
    return (await request<{ projects: ProjectSummary[] }>('projects.php')).projects
  }

  async getProject(id: string): Promise<Project | null> {
    try {
      const { project: row } = await request<{ project: ProjectRow }>(`projects.php?id=${encodeURIComponent(id)}`)
      const data = JSON.parse(row.data) as Project | null
      return data?.document ? { ...data, id: row.id, name: row.name, thumbnail: row.thumbnail ?? data.thumbnail } : null
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }
  }

  async createProject(project: Project) {
    await this.saveProject(project)
    return project
  }

  async saveProject(project: Project) {
    const { thumbnail, ...rest } = project
    const { baseMap, cayoPerico, elements } = project.document
    await post('projects.php', {
      id: project.id,
      name: project.name,
      type: 'minimap',
      thumbnail: thumbnail ?? null,
      summary: { preset: baseMap.preset, cayoPerico: !!cayoPerico, elementCount: elements.length },
      // Sent as text so the server stores it untouched instead of re-encoding the document.
      data: JSON.stringify(rest),
    })
  }

  async deleteProject(id: string) {
    await request(`projects.php?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
  }

  async listHistory() {
    return (await request<{ history: HistoryEntry[] }>('history.php')).history
  }

  async addHistory(entry: HistoryEntry) {
    // The log is a convenience: losing an entry must not fail the action it describes.
    await post('history.php', entry).catch(() => null)
  }

  async uploadAsset(_ownerId: string, blob: Blob, name = 'image') {
    const form = new FormData()
    form.append('file', blob, name)
    return (await request<{ url: string }>('assets.php', { method: 'POST', body: form })).url
  }
}
