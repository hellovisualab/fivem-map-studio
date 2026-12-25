import type { MapDocument, OverlayFx, OverlayFxId, OverlayFxTargets } from '@/types'

export type OverlayFxGroupId = 'light' | 'radar' | 'weather' | 'screen'

export const OVERLAY_FX_GROUPS: { id: OverlayFxGroupId; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'radar', label: 'Radar' },
  { id: 'weather', label: 'Weather' },
  { id: 'screen', label: 'Screen' },
]

export interface OverlayFxDef {
  id: OverlayFxId
  group: OverlayFxGroupId
  label: string
  blurb: string
  usesColor?: boolean
  /** Also uses the second accent. */
  usesColor2?: boolean
}

export const DEFAULT_FX_TARGETS: OverlayFxTargets = { radar: true, bigmap: true, pause: true }

export const DEFAULT_OVERLAY_FX: OverlayFx = {
  ids: [],
  targets: { ...DEFAULT_FX_TARGETS },
  intensity: 0.7,
  speed: 1,
  color: '#ec4899',
  color2: '#22d3ee',
}

/** Surfaces in the order the editor lists them. */
export const FX_SURFACES: { id: keyof OverlayFxTargets; label: string; short: string; blurb: string }[] = [
  { id: 'radar', label: 'Minimap', short: 'Minimap', blurb: 'The radar in the corner' },
  { id: 'bigmap', label: 'Expanded radar', short: 'Bigmap', blurb: 'Big radar (Z in GTA Online)' },
  { id: 'pause', label: 'Pause map', short: 'Pause map', blurb: 'Full-screen blip map' },
]

const def = (group: OverlayFxGroupId, id: OverlayFxId, label: string, blurb: string, colors: 0 | 1 | 2 = 0): OverlayFxDef => ({
  id,
  group,
  label,
  blurb,
  usesColor: colors > 0,
  usesColor2: colors > 1,
})

/** Effects painted over the in-game maps by the exported NUI page (see overlayRuntime.js). */
export const OVERLAY_FX_BY_ID: Record<OverlayFxId, OverlayFxDef> = {
  glow: def('light', 'glow', 'Neon glow', 'Lit neon tube around the map', 1),
  comet: def('light', 'comet', 'Light trails', 'Two comets racing around the frame', 2),
  plasma: def('light', 'plasma', 'Plasma', 'Living strands of energy', 2),
  electric: def('light', 'electric', 'Electric arcs', 'Lightning crawling along the edge', 1),
  breathe: def('light', 'breathe', 'Breathe', 'Aura that swells and settles', 1),
  pulse: def('light', 'pulse', 'Pulse', 'Shockwave that lights the frame', 1),
  hue: def('light', 'hue', 'RGB flow', 'Rainbow strip, cycles effect colors', 1),
  police: def('light', 'police', 'Police lights', 'Red and blue lightbar'),
  radar: def('radar', 'radar', 'Radar sweep', 'Scope with afterglow and contacts', 1),
  ripple: def('radar', 'ripple', 'Sonar ping', 'Echoes from the player', 1),
  tactical: def('radar', 'tactical', 'Tactical HUD', 'Reticle, rulers and brackets', 1),
  heartbeat: def('radar', 'heartbeat', 'Heartbeat', 'ECG monitor in step with the pulse', 1),
  hologram: def('radar', 'hologram', 'Hologram', 'Projected hex grid and beam', 1),
  matrix: def('radar', 'matrix', 'Digital rain', 'Falling code', 1),
  fire: def('weather', 'fire', 'Fire', 'Flames and rising embers'),
  smoke: def('weather', 'smoke', 'Smoke', 'Drifting volumetric wisps'),
  rain: def('weather', 'rain', 'Rain on glass', 'Beads and running drops'),
  snow: def('weather', 'snow', 'Snowfall', 'Flakes in depth, settled on top'),
  frost: def('weather', 'frost', 'Frost', 'Ice crystals with glints'),
  shimmer: def('screen', 'shimmer', 'Glass shine', 'Polished pane and passing light'),
  vignette: def('screen', 'vignette', 'Vignette', 'Lens falloff towards the edges'),
  scanlines: def('screen', 'scanlines', 'CRT screen', 'Phosphor lines and hum bar'),
  nightvision: def('screen', 'nightvision', 'Night vision', 'Green tube with sensor noise'),
  vhs: def('screen', 'vhs', 'VHS camcorder', 'Tape noise, tracking and REC'),
  flicker: def('screen', 'flicker', 'Signal loss', 'Power dips that recover'),
  glitch: def('screen', 'glitch', 'Glitch', 'Torn RGB bursts and blocks'),
}

export const OVERLAY_FX: OverlayFxDef[] = Object.values(OVERLAY_FX_BY_ID)

/** One-tap looks: effects, colors and balance that work together. */
export const OVERLAY_SCENES: { id: string; label: string; fx: Pick<OverlayFx, 'ids' | 'intensity' | 'speed' | 'color' | 'color2' | 'amounts'> }[] = [
  { id: 'neon', label: 'Neon city', fx: { ids: ['glow', 'comet', 'shimmer'], intensity: 0.75, speed: 1, color: '#ec4899', color2: '#22d3ee', amounts: { shimmer: 0.7 } } },
  { id: 'cyber', label: 'Cyberpunk', fx: { ids: ['plasma', 'hologram', 'glitch'], intensity: 0.7, speed: 1, color: '#d946ef', color2: '#22d3ee', amounts: { hologram: 0.6 } } },
  { id: 'pursuit', label: 'Pursuit', fx: { ids: ['police', 'tactical', 'vignette'], intensity: 0.8, speed: 1.1, color: '#93c5fd', color2: '#3b82f6', amounts: { vignette: 0.7 } } },
  { id: 'hurricane', label: 'Hurricane', fx: { ids: ['electric', 'rain', 'flicker'], intensity: 0.75, speed: 1, color: '#7dd3fc', color2: '#e0f2fe', amounts: { flicker: 0.6 } } },
  { id: 'inferno', label: 'Inferno', fx: { ids: ['fire', 'smoke', 'vignette'], intensity: 0.75, speed: 1, color: '#fb923c', color2: '#facc15', amounts: { smoke: 0.7 } } },
  { id: 'arctic', label: 'Arctic', fx: { ids: ['snow', 'frost'], intensity: 0.75, speed: 0.9, color: '#bae6fd', color2: '#ffffff' } },
  { id: 'submarine', label: 'Submarine', fx: { ids: ['glow', 'radar', 'ripple', 'vignette'], intensity: 0.7, speed: 0.9, color: '#34d399', color2: '#a7f3d0', amounts: { glow: 0.5 } } },
  { id: 'nightops', label: 'Night ops', fx: { ids: ['tactical', 'nightvision'], intensity: 0.75, speed: 1, color: '#4ade80', color2: '#bbf7d0' } },
  { id: 'hacker', label: 'Hacker', fx: { ids: ['breathe', 'matrix', 'glitch'], intensity: 0.75, speed: 1, color: '#22c55e', color2: '#a3e635', amounts: { breathe: 0.7 } } },
  { id: 'camcorder', label: 'Camcorder', fx: { ids: ['scanlines', 'vhs'], intensity: 0.65, speed: 1, color: '#e5e7eb', color2: '#f43f5e' } },
  { id: 'rgb', label: 'RGB rig', fx: { ids: ['hue', 'shimmer'], intensity: 0.8, speed: 1, color: '#ec4899', color2: '#22d3ee' } },
  { id: 'vital', label: 'Vital signs', fx: { ids: ['heartbeat', 'vignette'], intensity: 0.8, speed: 1, color: '#f43f5e', color2: '#fda4af', amounts: { vignette: 0.6 } } },
]

export const MAX_FX_AMOUNT = 1.5

const FX_IDS = new Set<string>(OVERLAY_FX.map((f) => f.id))

export function isOverlayFxId(id: string): id is OverlayFxId {
  return FX_IDS.has(id)
}

export function sanitizeFxColor(color: string | undefined, fallback = DEFAULT_OVERLAY_FX.color) {
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback
}

export function overlayFxOf(doc: Pick<MapDocument, 'overlayFx'> | null | undefined): OverlayFx {
  const raw = doc?.overlayFx
  const ids = (raw?.ids ?? []).filter(isOverlayFxId)
  const ordered = OVERLAY_FX.map((f) => f.id).filter((id) => ids.includes(id))
  const targets = raw?.targets
  return {
    ids: ordered,
    targets: {
      radar: targets?.radar ?? true,
      bigmap: targets?.bigmap ?? true,
      pause: targets?.pause ?? true,
    },
    intensity: clamp(raw?.intensity ?? DEFAULT_OVERLAY_FX.intensity, 0, 1),
    speed: clamp(raw?.speed ?? DEFAULT_OVERLAY_FX.speed, 0.25, 3),
    color: sanitizeFxColor(raw?.color),
    color2: sanitizeFxColor(raw?.color2, DEFAULT_OVERLAY_FX.color2),
    amounts: Object.fromEntries(
      ordered.filter((id) => typeof raw?.amounts?.[id] === 'number').map((id) => [id, clamp(raw!.amounts![id]!, 0, MAX_FX_AMOUNT)]),
    ),
  }
}

export function toggleOverlayFx(ids: OverlayFxId[], id: OverlayFxId): OverlayFxId[] {
  const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
  return OVERLAY_FX.map((f) => f.id).filter((x) => next.includes(x))
}

export function overlayFxUsesColor(ids: OverlayFxId[]) {
  return ids.some((id) => OVERLAY_FX_BY_ID[id].usesColor)
}

export function overlayFxUsesColor2(ids: OverlayFxId[]) {
  return ids.some((id) => OVERLAY_FX_BY_ID[id].usesColor2)
}

function clamp(n: number, min: number, max: number) {
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, n))
}
