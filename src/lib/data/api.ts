import type { HistoryEntry, Project, ProjectSummary, UserProfile } from '@/types'
import type { Credentials, DataService } from './types'
const BASE = `${import.meta.env.BASE_URL}api/`
async function req(path: string, init: RequestInit = {}): Promise<any> { const res = await fetch(BASE + path, { credentials: 'same-origin', headers: init.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' }, ...init }); const data = await res.json().catch(() => null); if (!res.ok || !data?.ok) throw new Error(data?.error || `Request failed (${res.status})`); return data }
const post = (path: string, body?: unknown) => req(path, { method: 'POST', body: JSON.stringify(body ?? {}) })
function toProfile(data: any): UserProfile { const p = data.profile ?? {}; const u = data.user ?? {}; return { id: String(p.id ?? u.id), email: p.email ?? u.email, displayName: p.displayName ?? u.name ?? 'Player', plan: p.plan === 'supporter' ? 'supporter' : 'free', createdAt: p.createdAt ?? new Date().toISOString(), exportsToday: p.exportsToday ?? 0, lastExportDate: p.lastExportDate ?? null, storageUsed: p.storageUsed ?? 0 } }
const summarize = (p: Project): ProjectSummary => ({ id: p.id, name: p.name, createdAt: p.createdAt, updatedAt: p.updatedAt, thumbnail: p.thumbnail, preset: p.document?.baseMap?.preset, cayoPerico: !!p.document?.cayoPerico, elementCount: p.document?.elements?.length ?? 0, sizeBytes: JSON.stringify(p.document ?? {}).length })
function parseProject(row: any): Project | null { try { const data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data; if (data && data.document) return { ...data, id: row.id, name: row.name, thumbnail: row.thumbnail ?? data.thumbnail } } catch { /* ignore */ } return null }
export class ApiDataService implements DataService {
  readonly mode = 'supabase' as const
  private listeners = new Set<(u: UserProfile | null) => void>()
  private emit(u: UserProfile | null) { for (const l of this.listeners) l(u) }
  async getCurrentUser() { try { return toProfile(await req('auth.php?action=me')) } catch { return null } }
  onAuthChange(cb: (user: UserProfile | null) => void) { this.listeners.add(cb); return () => { this.listeners.delete(cb) } }
  async signIn({ email, password }: Credentials) { const profile = toProfile(await post('auth.php?action=login', { email, password })); this.emit(profile); return profile }
  async signUp({ email, password, displayName }: Credentials & { displayName: string }) { const profile = toProfile(await post('auth.php?action=register', { email, password, name: displayName })); this.emit(profile); return profile }
  async signOut() { await post('auth.php?action=logout').catch(() => null); this.emit(null) }
  async deleteAccount() { await post('auth.php?action=delete'); this.emit(null) }
  async updateProfile(_userId: string, patch: Partial<UserProfile>) { if (patch.exportsToday !== undefined && patch.displayName === undefined && patch.plan === undefined) return toProfile({ profile: (await post('auth.php?action=export')).profile }); return toProfile({ profile: (await post('auth.php?action=profile', patch)).profile }) }
  async listProjects(_ownerId: string) { const { projects } = await req('projects.php'); return (projects as any[]).map((row) => { const p = parseProject(row); return p ? summarize(p) : { id: row.id, name: row.name, createdAt: row.created_at, updatedAt: row.updated_at, thumbnail: row.thumbnail ?? undefined, preset: undefined as never, elementCount: 0, sizeBytes: 0 } }) }
  async getProject(id: string) { try { const { project } = await req(`projects.php?id=${encodeURIComponent(id)}`); return parseProject(project) } catch { return null } }
  async createProject(project: Project) { await this.saveProject(project); return project }
  async saveProject(project: Project) { await post('projects.php', { id: project.id, name: project.name, type: 'minimap', thumbnail: project.thumbnail ?? null, data: project }) }
  async deleteProject(id: string) { await req(`projects.php?id=${encodeURIComponent(id)}`, { method: 'DELETE' }) }
  async listHistory(_ownerId: string): Promise<HistoryEntry[]> { const { history } = await req('history.php'); return history as HistoryEntry[] }
  async addHistory(entry: HistoryEntry & { ownerId?: string }) { await post('history.php', entry).catch(() => null) }
  async uploadAsset(_ownerId: string, blob: Blob, name = 'asset.png') { const form = new FormData(); form.append('file', blob, name); const data = await req('assets.php', { method: 'POST', body: form }); return data.url as string }
  async getUserData<T>(key: string): Promise<T | null> { const data = await req(`userdata.php?k=${encodeURIComponent(key)}`); return (data.v ?? data.value ?? null) as T | null }
  async putUserData(key: string, value: unknown) { await req('userdata.php', { method: 'PUT', body: JSON.stringify({ k: key, v: value }) }) }
}
