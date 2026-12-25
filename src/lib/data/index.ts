import { isSupabaseConfigured } from '../supabase'
import { ApiDataService, probeApi } from './api'
import { LocalDataService } from './local'
import { SupabaseDataService } from './supabase'
import type { DataMode, DataService } from './types'

const LAST_MODE_KEY = 'labseve7:data-mode'

let service: DataService | null = null
let pending: Promise<DataService> | null = null

function create(mode: DataMode): DataService {
  if (mode === 'api') return new ApiDataService()
  if (mode === 'supabase') return new SupabaseDataService()
  return new LocalDataService()
}

function lastMode() {
  try {
    return localStorage.getItem(LAST_MODE_KEY)
  } catch {
    return null
  }
}

/**
 * Picks where accounts and projects live: the PHP API when it answers next to the app, else
 * Supabase when it is configured, else this browser (IndexedDB). `VITE_DATA_MODE` forces one.
 * A server that worked before and is down now stays selected: switching to the empty local
 * storage would look like every project was lost.
 */
async function detectMode(): Promise<DataMode> {
  const forced = import.meta.env.VITE_DATA_MODE as string | undefined
  if (forced === 'api' || forced === 'local' || (forced === 'supabase' && isSupabaseConfigured)) return forced
  const api = await probeApi()
  if (api === 'ready' || (api === 'unreachable' && lastMode() === 'api')) return 'api'
  return isSupabaseConfigured ? 'supabase' : 'local'
}

/** Must settle before `getData()` is used; safe to call more than once. */
export function initData(): Promise<DataService> {
  pending ??= detectMode().then((mode) => {
    try {
      localStorage.setItem(LAST_MODE_KEY, mode)
    } catch {
      /* only a hint for the next visit */
    }
    service = create(mode)
    return service
  })
  return pending
}

export function getData(): DataService {
  if (!service) throw new Error('Data service used before initData() finished')
  return service
}

export type { DataMode, DataService } from './types'
