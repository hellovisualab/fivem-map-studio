import { ApiDataService } from './api'
import type { DataService } from './types'
let service: ApiDataService | null = null
export function getData(): DataService { if (!service) service = new ApiDataService(); return service }
export function getApi(): ApiDataService { if (!service) service = new ApiDataService(); return service }
export type { DataService } from './types'
