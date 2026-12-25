// Radar overlay effects, shared by the editor preview and the exported FiveM NUI
// page (html/overlay.js, where the `export` keywords are stripped). Keep this file
// plain ES2019 without imports: it runs unchanged in the game's embedded browser.
//
// The page is a transparent layer over the game: it can add light and shade, but it
// cannot read or recolour the map underneath. Light is drawn additively ("lighter").
// Everything soft (glows, smoke, frost, glass) is painted once into a cached picture and
// only blitted per frame; motion is a pure function of time, so nothing accumulates.

const TAU = Math.PI * 2

/** Room kept around a surface for outer glows, in effect units (see `surfaceUnit`). */
export const FX_BLEED_UNITS = 30

/**
 * Screen rectangle of the vanilla radar, in pixels. Radar size measured by
 * glitchdetector (fivem-minimap-anchor): width = screen height / 4, height =
 * screen height / 5.674, inset by the safe zone (5% per 0.1 below 1.0). On
 * screens wider than 16:9 the HUD stays inside a centred 16:9 area.
 */
export function minimapRect(resX, resY, safeZone) {
  return hudCorner(resX, resY, safeZone, resY / 4, resY / 5.674)
}

/**
 * The expanded radar (IS_BIGMAP_ACTIVE, Z in GTA Online): same corner, height / 2.52
 * wide and height / 2.3374 tall, as measured by Boost-DynamicHud.
 */
export function bigmapRect(resX, resY, safeZone) {
  return hudCorner(resX, resY, safeZone, resY / 2.52, resY / 2.3374)
}

/** The full-screen pause menu map, inset by the safe zone (at least 1.5% of the height). */
export function pauseMapRect(resX, resY, safeZone) {
  const margin = (1 - safeZone) * 0.5
  const ix = Math.max(resX * margin, resY * 0.015)
  const iy = Math.max(resY * margin, resY * 0.015)
  return { x: ix, y: iy, w: resX - ix * 2, h: resY - iy * 2 }
}

function hudCorner(resX, resY, safeZone, w, h) {
  const margin = (1 - safeZone) * 0.5
  const hudW = Math.min(resX, (resY * 16) / 9)
  const hudX = (resX - hudW) / 2
  return { x: hudX + hudW * margin, y: resY * (1 - margin) - h, w, h }
}

/**
 * Pixel size of one effect unit on a surface: 1% of the radar height, so lines and
 * glows keep the radar's weight; the larger maps get 1.6× that.
 */
export function surfaceUnit(surface, resY) {
  const radar = resY / 5.674 / 100
  return surface === 'radar' ? radar : radar * 1.6
}

// ── Math and color ───────────────────────────────────────────────────────────

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const fract = (v) => v - Math.floor(v)
const lerp = (a, b, k) => a + (b - a) * k
const smooth = (k) => k * k * (3 - 2 * k)
/** 0 below `a`, 1 above `b`, eased in between. */
const ramp = (a, b, v) => smooth(clamp((v - a) / (b - a), 0, 1))

function hexRgb(hex, fallback) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return fallback
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${clamp(a, 0, 1).toFixed(3)})`
const mix = (c, d, k) => [lerp(c[0], d[0], k), lerp(c[1], d[1], k), lerp(c[2], d[2], k)]
const WHITE = [255, 255, 255]
const BLACK = [0, 0, 0]
const ICE = [206, 232, 255]

function rotateHue(c, deg) {
  const r = c[0] / 255
  const g = c[1] / 255
  const b = c[2] / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  let h = 0
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
  }
  return hslRgb(h * 60 + deg, s, l)
}

function hslRgb(deg, s, l) {
  const h = ((deg % 360) + 360) % 360
  const C = (1 - Math.abs(2 * l - 1)) * s
  const X = C * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - C / 2
  const rgb = [
    [C, X, 0],
    [X, C, 0],
    [0, C, X],
    [0, X, C],
    [X, 0, C],
    [C, 0, X],
  ][Math.floor(h / 60) % 6]
  return [(rgb[0] + m) * 255, (rgb[1] + m) * 255, (rgb[2] + m) * 255]
}

/** 0 → 1 → 0 sine wave with the given period (seconds). */
const wave = (t, period) => 0.5 + 0.5 * Math.sin((t / period) * TAU)

/** Deterministic pseudo random number in [0, 1). */
function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** Smooth random signal in [0, 1) that takes a new value every whole `v`. */
function noise1(v, seed) {
  const i = Math.floor(v)
  return lerp(hash(i + seed * 57.3), hash(i + 1 + seed * 57.3), smooth(v - i))
}

// 64 × 64 lattice for the 2D noise behind fire and smoke.
let lattice = null
function noise2(x, y) {
  if (!lattice) {
    lattice = new Float32Array(4096)
    for (let i = 0; i < 4096; i++) lattice[i] = hash(i * 1.37 + 9.1)
  }
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = smooth(x - xi)
  const fy = smooth(y - yi)
  const x0 = xi & 63
  const x1 = (xi + 1) & 63
  const y0 = (yi & 63) * 64
  const y1 = ((yi + 1) & 63) * 64
  const a = lattice[y0 + x0]
  const c = lattice[y1 + x0]
  return lerp(a + (lattice[y0 + x1] - a) * fx, c + (lattice[y1 + x1] - c) * fx, fy)
}

/** Two sharp bumps per period ("lub-dub"), in step with the ECG trace below. */
function beat(t, period) {
  const p = (t % period) / period
  const bump = (c, w) => Math.exp(-((p - c) ** 2) / w)
  return Math.min(1, bump(0.1, 0.0016) + 0.7 * bump(0.3, 0.0022))
}

/** Normalized electrocardiogram trace (P wave, QRS spike, T wave) for phase 0–1. */
function ecg(p) {
  const g = (c, w, a) => a * Math.exp(-((p - c) ** 2) / w)
  return g(0.03, 0.0006, 0.12) - g(0.08, 0.00004, 0.18) + g(0.1, 0.0001, 1) - g(0.122, 0.00005, 0.3) + g(0.3, 0.0022, 0.24)
}

// ── Cached pictures ──────────────────────────────────────────────────────────

const pictures = new Map()
let picturePixels = 0
const MAX_PICTURES = 160
const MAX_PICTURE_PIXELS = 26e6

/**
 * A canvas kept between frames. `paint(ctx, w, h)` runs when it is new or when `stamp`
 * changes (e.g. the effect color); least recently used pictures are dropped first.
 */
function picture(key, w, h, stamp, paint) {
  const W = Math.max(1, Math.round(w))
  const H = Math.max(1, Math.round(h))
  const id = `${key}|${W}x${H}`
  let entry = pictures.get(id)
  if (entry) {
    pictures.delete(id)
  } else {
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    entry = { canvas, ctx: canvas.getContext('2d'), stamp: null }
    picturePixels += W * H
  }
  pictures.set(id, entry)
  if (entry.stamp !== stamp) {
    entry.stamp = stamp
    entry.ctx.setTransform(1, 0, 0, 1, 0, 0)
    entry.ctx.globalCompositeOperation = 'source-over'
    entry.ctx.globalAlpha = 1
    entry.ctx.clearRect(0, 0, W, H)
    paint(entry.ctx, W, H)
  }
  while (pictures.size > 1 && (pictures.size > MAX_PICTURES || picturePixels > MAX_PICTURE_PIXELS)) {
    const oldest = pictures.keys().next().value
    if (oldest === id) break
    const old = pictures.get(oldest).canvas
    picturePixels -= old.width * old.height
    pictures.delete(oldest)
  }
  return entry.canvas
}

/** A white mask filled with a color or gradient; repainted only when `stamp` changes. */
function tinted(key, mask, stamp, fill) {
  return picture(`${key}~tint`, mask.width, mask.height, stamp, (g, w, h) => {
    g.drawImage(mask, 0, 0)
    g.globalCompositeOperation = 'source-in'
    g.fillStyle = typeof fill === 'function' ? fill(g, w, h) : fill
    g.fillRect(0, 0, w, h)
  })
}

/** Soft round light, the building block for sparks, flakes and lens glows. */
function spark(color) {
  // 32 levels per channel: cycling colors reuse sprites instead of making one per frame.
  const q = color.map((v) => Math.round(clamp(v, 0, 255) / 8) * 8)
  return picture(`spark${q}`, 64, 64, 1, (g) => {
    const f = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    f.addColorStop(0, rgba(mix(q, WHITE, 0.75), 1))
    f.addColorStop(0.12, rgba(mix(q, WHITE, 0.35), 0.85))
    f.addColorStop(0.35, rgba(q, 0.32))
    f.addColorStop(0.65, rgba(q, 0.08))
    f.addColorStop(1, rgba(q, 0))
    g.fillStyle = f
    g.fillRect(0, 0, 64, 64)
  })
}

/** Dims everything around the map while the signal drops out (the flicker effect). */
let fade = 1

function glowDot(ctx, x, y, radius, color, alpha) {
  if (alpha <= 0.004 || radius <= 0) return
  ctx.globalAlpha = Math.min(1, alpha) * fade
  ctx.drawImage(spark(color), x - radius, y - radius, radius * 2, radius * 2)
  ctx.globalAlpha = fade
}

/** Black and white TV noise, drawn at a new random offset each frame. */
function grainTile() {
  return picture('grain', 160, 160, 1, (g) => {
    const d = g.createImageData(160, 160)
    for (let i = 0; i < 160 * 160; i++) {
      const v = hash(i * 0.731 + 3)
      d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v > 0.5 ? 255 : 0
      d.data[i * 4 + 3] = Math.abs(v - 0.5) * 2 * 255 * hash(i * 1.93 + 8)
    }
    g.putImageData(d, 0, 0)
  })
}

function grain(p, alpha, size) {
  const { ctx, r } = p
  const s = 160 * size
  const f = Math.floor(p.t * 24)
  const ox = hash(f) * s
  const oy = hash(f + 0.5) * s
  ctx.save()
  ctx.globalAlpha = clamp(alpha, 0, 1)
  ctx.imageSmoothingEnabled = false
  const tile = grainTile()
  for (let y = r.y - oy; y < r.y + r.h; y += s) for (let x = r.x - ox; x < r.x + r.w; x += s) ctx.drawImage(tile, x, y, s, s)
  ctx.restore()
}

/** Tileable fractal clouds (alpha), the texture behind smoke and mist. */
function cloudTile() {
  return picture('cloud', 192, 192, 1, (g) => {
    const n = 192
    const d = g.createImageData(n, n)
    // Value noise that repeats after `f` cells, so the tile has no seams.
    const wrap = (x, y, f, seed) => {
      const xi = Math.floor(x * f)
      const yi = Math.floor(y * f)
      const fx = smooth(x * f - xi)
      const fy = smooth(y * f - yi)
      const at = (i, j) => hash((((xi + i) % f) + f) % f + ((((yi + j) % f) + f) % f) * 41.3 + seed)
      return lerp(lerp(at(0, 0), at(1, 0), fx), lerp(at(0, 1), at(1, 1), fx), fy)
    }
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = x / n
        const v = y / n
        // Bending the space first turns the lattice's straight edges into curls.
        const a = u + (wrap(u, v, 3, 5) - 0.5) * 0.32 + (wrap(u, v, 8, 6) - 0.5) * 0.09
        const b = v + (wrap(u, v, 3, 7) - 0.5) * 0.32 + (wrap(u, v, 8, 8) - 0.5) * 0.09
        const sum = wrap(a, b, 4, 11) * 0.46 + wrap(a, b, 9, 23) * 0.28 + wrap(a, b, 19, 31) * 0.16 + wrap(a, b, 40, 47) * 0.1
        const i = (y * n + x) * 4
        d.data[i] = d.data[i + 1] = d.data[i + 2] = 255
        d.data[i + 3] = 255 * ramp(0.25, 0.64, sum)
      }
    g.putImageData(d, 0, 0)
  })
}

// ── Shapes shared by the effects ─────────────────────────────────────────────

function rrect(ctx, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + k, y)
  ctx.arcTo(x + w, y, x + w, y + h, k)
  ctx.arcTo(x + w, y + h, x, y + h, k)
  ctx.arcTo(x, y + h, x, y, k)
  ctx.arcTo(x, y, x + w, y, k)
  ctx.closePath()
}

/** Path of the map's frame, `grow` pixels outside its edge. */
function framePath(p, grow) {
  const { r } = p
  rrect(p.ctx, r.x - grow, r.y - grow, r.w + grow * 2, r.h + grow * 2, p.corner + grow * 0.5)
}

/** Position (and outward normal) at `k` (0–1, clockwise from the top left) along the frame. */
function frameAt(p, k, grow) {
  const x = p.r.x - grow
  const y = p.r.y - grow
  const w = p.r.w + grow * 2
  const h = p.r.h + grow * 2
  let s = fract(k) * 2 * (w + h)
  if (s < w) return { x: x + s, y, nx: 0, ny: -1 }
  s -= w
  if (s < h) return { x: x + w, y: y + s, nx: 1, ny: 0 }
  s -= h
  if (s < w) return { x: x + w - s, y: y + h, nx: 0, ny: 1 }
  return { x, y: y + h - (s - w), nx: -1, ny: 0 }
}

/**
 * White glow hugging the frame, blurred by `blur` units: painted once, at reduced
 * resolution since it has no detail. Drawn with `drawHalo`.
 */
function haloMask(p, blur, line) {
  const { r, u } = p
  const pad = FX_BLEED_UNITS * u
  const s = clamp(1.6 / u, 0.2, 1)
  return picture(`halo${blur}/${line}/${u.toFixed(2)}`, (r.w + pad * 2) * s, (r.h + pad * 2) * s, 1, (g) => {
    // Only the shadow lands on the canvas: the stroke itself is drawn far outside.
    const off = 1e4
    g.shadowColor = '#fff'
    g.shadowOffsetX = off
    g.strokeStyle = '#fff'
    g.lineJoin = 'round'
    for (const [k, w] of [
      [1, 1],
      [0.45, 1],
      [0.18, 0.7],
    ]) {
      g.shadowBlur = blur * u * s * k * 2
      g.lineWidth = Math.max(0.7, line * u * s * w)
      rrect(g, pad * s - off, pad * s, r.w * s, r.h * s, p.corner * s)
      g.stroke()
    }
  })
}

/** Draws the frame glow in `fill` (color or gradient factory, identified by `stamp`). */
function drawHalo(p, blur, line, stamp, fill, alpha, grow) {
  if (alpha <= 0.004) return
  const { ctx, r, u } = p
  const pad = FX_BLEED_UNITS * u + (grow || 0)
  const mask = haloMask(p, blur, line)
  const slot = typeof fill === 'function' ? stamp : ''
  ctx.globalAlpha = Math.min(1, alpha) * fade
  ctx.drawImage(tinted(`halo${blur}/${line}/${u.toFixed(2)}${slot}`, mask, stamp, fill), r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2)
  ctx.globalAlpha = fade
}

const haloColor = (p, blur, line, c, alpha, grow) => drawHalo(p, blur, line, rgba(c, 1), rgba(c, 1), alpha, grow)

/** White mask that is empty in the middle and solid towards the edges. */
function edgeMask(p, name, from, power) {
  const { r } = p
  const w = clamp(r.w, 16, 240)
  return picture(`edge${name}`, w, (w * r.h) / r.w, 1, (g, W, H) => {
    const d = g.createImageData(W, H)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const dx = ((x + 0.5) / W) * 2 - 1
        const dy = ((y + 0.5) / H) * 2 - 1
        // Between a circle and the rectangle, like light falling off in a lens.
        const k = (dx * dx * dx * dx + dy * dy * dy * dy) ** 0.25 * 0.55 + Math.hypot(dx, dy) * 0.45
        const i = (y * W + x) * 4
        d.data[i] = d.data[i + 1] = d.data[i + 2] = 255
        d.data[i + 3] = 255 * ramp(from, 1.18, k) ** power
      }
    g.putImageData(d, 0, 0)
  })
}

function drawEdge(p, name, from, power, color, alpha) {
  if (alpha <= 0.004) return
  const { ctx, r } = p
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.drawImage(tinted(`edge${name}`, edgeMask(p, name, from, power), rgba(color, 1), rgba(color, 1)), r.x, r.y, r.w, r.h)
  ctx.globalAlpha = 1
}

function fillMap(p, c, alpha) {
  if (alpha <= 0.002) return
  p.ctx.fillStyle = rgba(c, alpha)
  p.ctx.fillRect(p.r.x, p.r.y, p.r.w, p.r.h)
}

/** Expanding wavefront: sharp leading edge, light trailing off behind it. */
function shockwave(p, radius, width, c, alpha) {
  if (alpha <= 0.004 || radius < 1) return
  const { ctx, cx, cy } = p
  const inner = Math.max(0, radius - width)
  const g = ctx.createRadialGradient(cx, cy, inner, cx, cy, radius + 1)
  g.addColorStop(0, rgba(c, 0))
  g.addColorStop(0.55, rgba(c, alpha * 0.16))
  g.addColorStop(0.86, rgba(c, alpha * 0.55))
  g.addColorStop(0.97, rgba(mix(c, WHITE, 0.55), alpha))
  g.addColorStop(1, rgba(c, 0))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx, cy, radius + 1, 0, TAU)
  if (inner > 0) ctx.arc(cx, cy, inner, 0, TAU, true)
  ctx.fill()
}

function conic(ctx, angle, x, y, stops) {
  if (typeof ctx.createConicGradient !== 'function') return null
  const g = ctx.createConicGradient(angle, x, y)
  for (const [k, c] of stops) g.addColorStop(clamp(k, 0, 1), c)
  return g
}

function polyline(ctx, pts) {
  ctx.beginPath()
  for (let i = 0; i < pts.length; i++) {
    if (i) ctx.lineTo(pts[i][0], pts[i][1])
    else ctx.moveTo(pts[i][0], pts[i][1])
  }
}

/** A line of light: wide soft halo, colored body and white-hot core. */
function lightStroke(ctx, c, width, alpha) {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const [w, k, a] of [
    [6, 0, 0.1],
    [3, 0.1, 0.22],
    [1.5, 0.35, 0.6],
    [0.6, 0.85, 1],
  ]) {
    ctx.strokeStyle = rgba(mix(c, WHITE, k), alpha * a)
    ctx.lineWidth = Math.max(0.6, width * w)
    ctx.stroke()
  }
}

// ── Signal state used by several effects ─────────────────────────────────────

/** How far the picture has dropped out (0–1): sudden dips that recover, now and then a stutter. */
function flickerAmount(t) {
  let k = 0
  for (let i = 0; i < 2; i++) {
    const slot = Math.floor(t / 1.35) - i
    if (hash(slot + 4.2) < 0.3) continue
    const since = t - (slot + 0.55 * hash(slot + 1.7)) * 1.35
    if (since < 0) continue
    const stutter = hash(slot + 7.7) > 0.5 && since < 0.32 ? 0.45 + 0.55 * hash(Math.floor(since * 26) + slot * 3.1) : 1
    k = Math.max(k, (0.45 + 0.55 * hash(slot + 2.9)) * stutter * Math.exp(-since * 6.5))
  }
  return k + 0.05 * hash(Math.floor(t * 30))
}

/** Interference bursts: strength (0 = clean) and a seed that changes with every torn frame. */
function glitchState(t) {
  const slot = Math.floor(t / 1.15)
  if (hash(slot + 21) < 0.38) return null
  const start = 0.6 * hash(slot + 5)
  const length = 0.14 + 0.3 * hash(slot + 9)
  const k = (t / 1.15 - slot - start) / length
  if (k < 0 || k > 1) return null
  return { k: Math.sin(k * Math.PI) ** 0.5 * (0.55 + 0.45 * hash(slot + 3)), seed: Math.floor(t * 20) }
}

// ── Effects ──────────────────────────────────────────────────────────────────
// Each painter gets `p`: { ctx, r, u, t, I, c, light, hot, c2, cx, cy, corner, diag }.
// `inside` painters are clipped to the map; `around` painters may bleed over its frame.

const inside = {
  nightvision(p) {
    const { ctx, I, t, u } = p
    fillMap(p, [4, 34, 12], 0.12 + 0.18 * I)
    ctx.globalCompositeOperation = 'lighter'
    fillMap(p, [60, 255, 100], (0.07 + 0.13 * I) * (0.94 + 0.06 * noise1(t * 11, 3)))
    // Light amplification blooms in the middle of the tube.
    glowDot(ctx, p.cx, p.cy, p.r.h * 0.9, [90, 255, 130], 0.1 * I)
    grain(p, 0.05 + 0.1 * I, Math.max(1, u * 0.45))
    // Scintillation: single photons hitting the intensifier.
    const f = Math.floor(t * 20)
    for (let i = 0; i < 14; i++) glowDot(ctx, p.r.x + hash(f + i * 3.7) * p.r.w, p.r.y + hash(f + i * 5.9) * p.r.h, (0.6 + 1.2 * hash(f + i)) * u, [190, 255, 200], 0.6 * I)
    ctx.globalCompositeOperation = 'source-over'
    drawEdge(p, 'tube', 0.66, 1.4, [0, 8, 2], 0.55 + 0.4 * I)
  },

  hologram(p) {
    const { ctx, r, u, t, I } = p
    const hum = 0.86 + 0.14 * noise1(t * 9, 1)
    ctx.globalCompositeOperation = 'lighter'
    fillMap(p, p.c, (0.03 + 0.06 * I) * hum)
    // Hexagonal emitter grid.
    const s = 4.4 * u
    const hex = picture(`hex${u.toFixed(2)}`, r.w, r.h, 1, (g, W, H) => {
      g.strokeStyle = '#fff'
      g.lineWidth = Math.max(0.6, 0.22 * u)
      const dx = s * Math.sqrt(3)
      for (let row = -1; row * s * 1.5 < H + s; row++)
        for (let x = row % 2 ? 0 : dx / 2; x < W + dx; x += dx) {
          g.beginPath()
          for (let i = 0; i < 6; i++) g.lineTo(x + s * Math.sin((i * TAU) / 6), row * s * 1.5 + s * Math.cos((i * TAU) / 6))
          g.closePath()
          g.stroke()
        }
    })
    ctx.globalAlpha = (0.16 + 0.2 * I) * hum
    ctx.drawImage(tinted(`hex${u.toFixed(2)}`, hex, rgba(p.light, 1), rgba(p.light, 1)), r.x, r.y)
    ctx.globalAlpha = 1
    // The projector sits below the picture; its light thins out upwards.
    const beam = ctx.createLinearGradient(0, r.y + r.h, 0, r.y)
    beam.addColorStop(0, rgba(p.c, (0.16 + 0.22 * I) * hum))
    beam.addColorStop(0.35, rgba(p.c, 0.05 * I))
    beam.addColorStop(1, rgba(p.c, 0))
    ctx.fillStyle = beam
    ctx.fillRect(r.x, r.y, r.w, r.h)
    // Interlaced lines drift up, and a refresh band sweeps through them.
    const gap = Math.max(3, 1.6 * u)
    ctx.fillStyle = rgba(p.light, 0.05 + 0.07 * I)
    for (let y = r.y + r.h - ((t * 3 * u) % gap); y > r.y; y -= gap) ctx.fillRect(r.x, y, r.w, Math.max(1, gap * 0.3))
    const by = r.y + r.h * (1.25 - 1.5 * fract(t / 3.1))
    const band = ctx.createLinearGradient(0, by - 9 * u, 0, by + 9 * u)
    band.addColorStop(0, rgba(p.c, 0))
    band.addColorStop(0.42, rgba(p.c, 0.16 * I))
    band.addColorStop(0.5, rgba(p.hot, 0.2 + 0.45 * I))
    band.addColorStop(0.53, rgba(p.c, 0.18 * I))
    band.addColorStop(1, rgba(p.c, 0))
    ctx.fillStyle = band
    ctx.fillRect(r.x, by - 9 * u, r.w, 18 * u)
  },

  smoke(p) {
    const { ctx, r, t, I } = p
    const cloud = cloudTile()
    // Two cloud fields drifting apart cut each other into wisps that keep changing shape.
    const w = 200
    const h = (w * r.h) / r.w
    const field = (g, alpha, size, vx, vy, op) => {
      const s = size * w
      const x0 = -fract(t * vx) * s
      const y0 = -fract(t * vy) * s
      g.globalCompositeOperation = op
      g.globalAlpha = alpha
      const tile = g.createPattern(cloud, 'repeat')
      if (!tile) return
      g.save()
      g.translate(x0, y0)
      g.scale(s / 192, s / 192)
      g.fillStyle = tile
      g.fillRect(0, 0, 192 * 6, 192 * 6)
      g.restore()
    }
    for (let i = 0; i < 2; i++) {
      const wisps = picture(`smoke${i}`, w, h, t, (g, W, H) => {
        field(g, 1, i ? 1.5 : 0.85, i ? -0.021 : 0.034, i ? 0.013 : 0.022, 'source-over')
        field(g, 1, i ? 0.8 : 1.25, i ? 0.03 : -0.027, 0.041, 'destination-in')
        g.globalAlpha = 1
        g.globalCompositeOperation = 'source-in'
        g.fillStyle = i ? rgba(mix([222, 226, 234], p.c, 0.08), 1) : rgba(mix([112, 118, 130], p.c, 0.05), 1)
        g.fillRect(0, 0, W, H)
        // Smoke hugs the ground.
        g.globalCompositeOperation = 'destination-in'
        const lift = g.createLinearGradient(0, 0, 0, H)
        lift.addColorStop(0, 'rgba(0,0,0,0.35)')
        lift.addColorStop(1, 'rgba(0,0,0,1)')
        g.fillStyle = lift
        g.fillRect(0, 0, W, H)
      })
      ctx.globalAlpha = i ? 0.45 + 0.5 * I : 0.4 + 0.45 * I
      ctx.drawImage(wisps, r.x, r.y, r.w, r.h)
    }
    ctx.globalAlpha = 1
  },

  fire(p) {
    const { ctx, r, u, t, I } = p
    const W = 144
    const H = 88
    // On the full-screen map the fire stays a strip along the bottom.
    const fireH = Math.min(r.h, 150 * u)
    const fireY = r.y + r.h - fireH
    const flames = picture('fire', W, H, t, (g) => {
      const d = g.createImageData(W, H)
      const aspect = r.w / fireH
      const height = 0.3 + 0.26 * I
      for (let y = 0; y < H; y++) {
        const up = 1 - y / (H - 1)
        if (up > height * 1.5) continue
        for (let x = 0; x < W; x++) {
          const nx = (x / W) * 8 * aspect
          // Tongues lean and stretch as they rise.
          const sway = (noise2(nx * 0.5 + 20, up * 3 - t * 1.1) - 0.5) * up * 5
          const body = noise2(nx + sway, up * 3.6 - t * 2.4) * 0.66 + noise2((nx + sway) * 2.6 + 7, up * 9 - t * 4.6) * 0.34
          const fuel = 0.72 + 0.5 * noise2(nx * 0.45 + 40, t * 0.5)
          const heat = body * fuel * 1.45 - up / height - 0.06 + 0.1 * (1 - up)
          if (heat <= 0) continue
          // Hottest just above the fuel line; dark gaps open near the base.
          const k = Math.min(1, heat * 1.35) * (0.72 + 0.28 * ramp(0, 0.09, up))
          const i = (y * W + x) * 4
          d.data[i] = 255
          d.data[i + 1] = 38 + 200 * ramp(0.1, 1.05, k)
          d.data[i + 2] = 6 + 150 * ramp(0.72, 1.1, k)
          d.data[i + 3] = 240 * ramp(0, 0.55, k)
        }
      }
      g.putImageData(d, 0, 0)
    })
    // Firelight on the map, then the flames, then embers.
    ctx.globalCompositeOperation = 'lighter'
    const flare = 0.8 + 0.2 * noise1(t * 8, 2)
    const lit = ctx.createLinearGradient(0, r.y + r.h, 0, r.y)
    lit.addColorStop(0, rgba([255, 96, 20], (0.16 + 0.22 * I) * flare))
    lit.addColorStop(1, rgba([255, 70, 10], 0.02))
    ctx.fillStyle = lit
    ctx.fillRect(r.x, r.y, r.w, r.h)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 0.55 + 0.35 * I
    ctx.drawImage(flames, r.x, fireY, r.w, fireH + u)
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.18
    ctx.drawImage(flames, r.x, fireY, r.w, fireH + u)
    ctx.globalAlpha = 1
  },

  matrix(p) {
    const { ctx, r, u, t, I } = p
    const size = Math.max(6, 6.4 * u)
    const cols = Math.ceil(r.w / (size * 0.74))
    const rows = Math.ceil(r.h / size) + 1
    const chars = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎ0123456789'
    const n = chars.length
    const cell = Math.ceil(size)
    const atlas = picture('glyphs', cell * n, cell, 1, (g) => {
      g.fillStyle = '#fff'
      g.font = `bold ${size * 0.86}px "MS Gothic", "Noto Sans Mono CJK JP", Consolas, monospace`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      for (let i = 0; i < n; i++) g.fillText(chars[i], (i + 0.5) * cell, cell / 2)
    })
    const body = tinted('glyphs', atlas, rgba(p.c, 1), rgba(p.c, 1))
    const head = tinted('glyphsHead', atlas, rgba(p.hot, 1), rgba(p.hot, 1))
    fillMap(p, BLACK, 0.12 + 0.2 * I)
    ctx.globalCompositeOperation = 'lighter'
    for (let c = 0; c < cols; c++) {
      const speed = 5 + 7 * hash(c + 2)
      const tail = 5 + Math.floor(9 * hash(c + 8))
      const span = rows + tail + 4 * hash(c + 5)
      const lead = Math.floor((t * speed + hash(c) * span * 3) % span)
      for (let k = 0; k < tail; k++) {
        const row = lead - k
        if (row < 0 || row >= rows) continue
        // Glyphs change in place now and then.
        const ch = Math.floor(hash(c * 31 + row * 7 + Math.floor(t * 2.2 + hash(c + row) * 9)) * n)
        ctx.globalAlpha = k === 0 ? 0.55 + 0.45 * I : (1 - k / tail) ** 1.2 * (0.3 + 0.65 * I)
        ctx.drawImage(k === 0 ? head : body, ch * cell, 0, cell, cell, r.x + c * size * 0.74, r.y + row * size, size, size)
      }
    }
    ctx.globalAlpha = 1
  },

  hue(p) {
    const { ctx, r, I } = p
    ctx.globalCompositeOperation = 'lighter'
    const g = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h)
    for (let i = 0; i <= 4; i++) g.addColorStop(i / 4, rgba(hslRgb(p.t * 45 + i * 34, 0.95, 0.55), 0.05 + 0.13 * I))
    ctx.fillStyle = g
    ctx.fillRect(r.x, r.y, r.w, r.h)
  },

  pulse(p) {
    const { ctx, t, I, u } = p
    const k = fract(t / 1.9)
    ctx.globalCompositeOperation = 'lighter'
    const push = 1 - (1 - Math.min(1, k / 0.42)) ** 3
    shockwave(p, push * p.diag * 0.56, (8 + 26 * push) * u, p.c, (0.3 + 0.6 * I) * (1 - ramp(0.2, 0.46, k)))
    glowDot(ctx, p.cx, p.cy, 20 * u, p.c, (0.35 + 0.5 * I) * Math.exp(-k * 16))
    fillMap(p, p.c, (0.05 + 0.13 * I) * Math.exp(-Math.max(0, k - 0.3) * 6) * ramp(0.18, 0.34, k))
  },

  heartbeat(p) {
    const { ctx, r, u, t, I } = p
    const period = 1.15
    const k = beat(t, period)
    // Monitor graticule.
    const step = 6 * u
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = rgba(p.c, 0.06 + 0.07 * I)
    ctx.lineWidth = Math.max(0.6, 0.25 * u)
    ctx.beginPath()
    for (let x = r.x + step / 2; x < r.x + r.w; x += step) {
      ctx.moveTo(x, r.y)
      ctx.lineTo(x, r.y + r.h)
    }
    for (let y = r.y + step / 2; y < r.y + r.h; y += step) {
      ctx.moveTo(r.x, y)
      ctx.lineTo(r.x + r.w, y)
    }
    ctx.stroke()
    drawEdge(p, 'pulse', 0.55, 1.7, p.c, k * (0.2 + 0.45 * I))
    // The beam writes left to right over the previous trace, which fades as phosphor does.
    const sweep = 2.7
    const head = fract(t / sweep)
    const baseY = r.y + r.h * 0.8
    const amp = r.h * 0.17
    const N = clamp(Math.round(r.w / 2.2), 60, 260)
    const y = (age) => baseY - ecg(fract((t - age) / period)) * amp
    const parts = 9
    for (let s = 0; s < parts; s++) {
      const pts = []
      let broken = false
      for (let i = Math.floor((s * N) / parts); i <= Math.floor(((s + 1) * N) / parts); i++) {
        const back = (i / N) * 0.93
        const x = head - back
        if (x < 0 && x + back > 0 && !broken && pts.length) {
          polyline(ctx, pts)
          traceSegment(p, s / parts)
          pts.length = 0
          broken = true
        }
        pts.push([r.x + fract(x) * r.w, y(back * sweep)])
      }
      polyline(ctx, pts)
      traceSegment(p, s / parts)
    }
    const hx = r.x + head * r.w
    glowDot(ctx, hx, y(0), 9 * u, p.c, 0.55 + 0.45 * I)
    glowDot(ctx, hx, y(0), 3.4 * u, p.hot, 1)
  },

  radar(p) {
    const { ctx, r, u, t, I, cx, cy } = p
    const period = 3.4
    const R = p.diag / 2
    const ring = r.h * 0.47
    const a = (t / period) * TAU - Math.PI / 2
    // Scope face: range rings, cross hair and bearing marks.
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = rgba(p.light, 0.2 + 0.22 * I)
    ctx.lineWidth = Math.max(0.7, 0.36 * u)
    ctx.beginPath()
    for (const k of [1 / 3, 2 / 3, 1]) {
      ctx.moveTo(cx + ring * k, cy)
      ctx.arc(cx, cy, ring * k, 0, TAU)
    }
    ctx.moveTo(r.x, cy)
    ctx.lineTo(r.x + r.w, cy)
    ctx.moveTo(cx, r.y)
    ctx.lineTo(cx, r.y + r.h)
    for (let i = 0; i < 72; i++) {
      const len = (i % 6 ? 1.3 : 3) * u
      const cos = Math.cos((i / 72) * TAU)
      const sin = Math.sin((i / 72) * TAU)
      ctx.moveTo(cx + cos * ring, cy + sin * ring)
      ctx.lineTo(cx + cos * (ring - len), cy + sin * (ring - len))
    }
    ctx.stroke()
    // Phosphor persistence: bright at the beam, dying away over most of a turn.
    const trail = 4.4
    const f = trail / TAU
    const peak = 0.1 + 0.4 * I
    const glow = conic(
      ctx,
      a - trail,
      cx,
      cy,
      [0, 0.3, 0.55, 0.75, 0.88, 0.95, 1].map((k) => [f * k, rgba(p.c, peak * k ** 5)]).concat([
        [f + 0.0006, rgba(p.c, 0)],
        [1, rgba(p.c, 0)],
      ]),
    )
    if (glow) {
      ctx.fillStyle = glow
      ctx.fillRect(r.x, r.y, r.w, r.h)
    } else {
      // Browsers without conic gradients: nested wedges that all end at the beam.
      const steps = 40
      ctx.fillStyle = rgba(p.c, (peak * 2.4) / steps)
      for (let i = 1; i <= steps; i++) {
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.arc(cx, cy, R, a - (i / steps) ** 2 * 1.6, a)
        ctx.closePath()
        ctx.fill()
      }
    }
    polyline(ctx, [
      [cx, cy],
      [cx + Math.cos(a) * R, cy + Math.sin(a) * R],
    ])
    lightStroke(ctx, p.c, 0.75 * u, 0.45 + 0.5 * I)
    glowDot(ctx, cx, cy, 5 * u, p.c, 0.5 + 0.4 * I)
    // Returns light up as the beam passes and smear along its path.
    for (let n = 0; n < 7; n++) {
      const lap = Math.floor((a + Math.PI / 2 - hash(n + 1) * TAU) / TAU)
      const ang = hash(n + 1) * TAU + (hash(lap + n * 5) - 0.5) * 0.12
      const dist = (0.2 + 0.74 * hash(n + 11)) * ring
      const since = fract((a - ang) / TAU)
      const k = Math.exp(-since * 4.2) * (1 - ramp(0.8, 1, since))
      if (k < 0.02) continue
      ctx.strokeStyle = rgba(p.light, k * (0.35 + 0.6 * I))
      ctx.lineWidth = 1.7 * u
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(cx, cy, dist, ang - (1.6 * u) / dist, ang + (1.6 * u) / dist)
      ctx.stroke()
      glowDot(ctx, cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, (5 + 5 * k) * u, p.c, k * (0.4 + 0.5 * I))
    }
  },

  ripple(p) {
    const { ctx, u, t, I } = p
    const period = 2.8
    ctx.globalCompositeOperation = 'lighter'
    for (let n = 0; n < 2; n++) {
      const k = fract(t / period + n / 2)
      const out = 1 - (1 - k) ** 1.9
      const a = (1 - k) ** 1.5 * (0.3 + 0.65 * I)
      const R = out * p.diag * 0.56
      shockwave(p, R, (5 + 20 * out) * u, p.c, a)
      // A fainter echo follows the main front.
      shockwave(p, R * 0.8, (3 + 8 * out) * u, p.c, a * 0.4)
      glowDot(ctx, p.cx, p.cy, (9 + 30 * k) * u, p.c, Math.exp(-k * 13) * (0.5 + 0.5 * I))
    }
  },

  tactical(p) {
    const { ctx, r, u, t, I, cx, cy } = p
    ctx.globalCompositeOperation = 'lighter'
    const a = 0.35 + 0.6 * I
    // Edge rulers scroll slowly in opposite directions.
    ctx.strokeStyle = rgba(p.light, a * 0.6)
    ctx.lineWidth = Math.max(0.8, 0.4 * u)
    ctx.beginPath()
    const step = 3 * u
    const shift = (t * 2.4 * u) % (step * 5)
    for (let i = -5, x = -step * 5 + shift; x < r.w; i++, x += step) {
      if (x < 9 * u || x > r.w - 9 * u) continue
      const len = (i % 5 ? 1.4 : 3) * u
      ctx.moveTo(r.x + x, r.y + 2.4 * u)
      ctx.lineTo(r.x + x, r.y + 2.4 * u + len)
      ctx.moveTo(r.x + r.w - x, r.y + r.h - 2.4 * u)
      ctx.lineTo(r.x + r.w - x, r.y + r.h - 2.4 * u - len)
    }
    ctx.stroke()
    // Reticle around the player: a slow outer ring against a quicker inner one.
    const R = Math.min(r.h * 0.3, 34 * u)
    const arcs = (radius, count, fill, turn, width, color, alpha) => {
      ctx.strokeStyle = rgba(color, alpha)
      ctx.lineWidth = Math.max(0.8, width * u)
      ctx.lineCap = 'butt'
      ctx.beginPath()
      for (let i = 0; i < count; i++) {
        const s = turn + (i / count) * TAU
        ctx.moveTo(cx + Math.cos(s) * radius, cy + Math.sin(s) * radius)
        ctx.arc(cx, cy, radius, s, s + (TAU / count) * fill)
      }
      ctx.stroke()
    }
    const lock = ramp(0.55, 0.75, wave(t, 5.2))
    arcs(R, 3, 0.62, t * 0.5, 0.8, p.c, a)
    arcs(R * 1.09, 48, 0.3, -t * 0.16, 1.2, p.c, a * 0.5)
    arcs(R * lerp(0.82, 0.6, lock), 4, 0.36, -t * 0.9, 1.1, p.light, a)
    glowDot(ctx, cx, cy, R * 1.3, p.c, 0.1 + 0.18 * I * lock)
    // Corner brackets breathe in when the reticle locks.
    const b = 10 * u
    const m = lerp(3.2, 5, lock) * u
    const corners = [
      [r.x + m, r.y + m, 1, 1],
      [r.x + r.w - m, r.y + m, -1, 1],
      [r.x + r.w - m, r.y + r.h - m, -1, -1],
      [r.x + m, r.y + r.h - m, 1, -1],
    ]
    for (const [x, y, sx, sy] of corners) {
      polyline(ctx, [
        [x + b * sx, y],
        [x, y],
        [x, y + b * sy],
      ])
      lightStroke(ctx, p.c, 0.8 * u, a)
    }
    // Telemetry bars.
    for (let i = 0; i < 5; i++) {
      const w = (3 + 11 * noise1(t * 1.7 + i * 13, i)) * u
      ctx.fillStyle = rgba(i === 2 ? p.light : p.c, a * 0.75)
      ctx.fillRect(r.x + r.w - m - 3 * u - w, r.y + r.h - m - (13 - i * 2) * u, w, Math.max(1, 0.9 * u))
    }
  },

  rain(p) {
    const { ctx, r, u, t, I } = p
    // Wet glass softens the picture a little; the beads sit on top.
    fillMap(p, [150, 175, 200], 0.03 + 0.05 * I)
    const beads = (g, W, H, seed, count, min, max) => {
      for (let i = 0; i < count; i++) {
        const s = seed + i * 1.71
        waterDrop(g, hash(s) * W, hash(s + 0.4) * H, lerp(min, max, hash(s + 0.8) ** 2.6) * u, 0.85 + 0.4 * hash(s + 0.2))
      }
    }
    const area = clamp((r.w * r.h) / (u * u) / 14000, 0.4, 7)
    for (let i = 0; i < 3; i++) {
      // Beads form, sit and evaporate; three sets take turns so the glass never empties.
      const k = t / 9 + i / 3
      const layer = picture(`beads${i}/${u.toFixed(2)}`, r.w, r.h, Math.floor(k), (g, W, H) => beads(g, W, H, i * 97 + (Math.floor(k) % 50) * 13, Math.round(105 * area), 0.45, 2.7))
      const life = fract(k)
      ctx.globalAlpha = ramp(0, 0.16, life) * (1 - ramp(0.78, 1, life)) * (0.5 + 0.5 * I)
      ctx.drawImage(layer, r.x, r.y)
    }
    ctx.globalAlpha = 0.6 + 0.4 * I
    // Runners: drops that grow heavy, slip, stick and slip again, leaving a trail.
    const runners = Math.round((4 + 5 * I) * Math.sqrt(area))
    for (let i = 0; i < runners; i++) {
      const period = 3.4 + 3 * hash(i + 60)
      const k = t / period + hash(i + 61)
      const lap = Math.floor(k)
      const life = k - lap
      const size = (1.7 + 1.5 * hash(i + lap * 3.3)) * u
      const x0 = r.x + (0.04 + 0.92 * hash(i * 7.7 + lap)) * r.w
      const slide = (q) => q + 0.045 * Math.sin(q * 21 + i) + 0.03 * Math.sin(q * 47 + i * 2)
      const at = (q) => [x0 + (noise1(q * 5 + i * 9, 4) - 0.5) * 7 * u, r.y + (slide(q) * 1.2 - 0.08) * r.h]
      const [x, y] = at(life)
      const pts = []
      for (let j = 0; j <= 14; j++) pts.push(at(Math.max(0, life - (j / 14) * 0.34)))
      const g = ctx.createLinearGradient(0, y, 0, pts[14][1] - 0.01)
      g.addColorStop(0, 'rgba(225,240,255,0.26)')
      g.addColorStop(1, 'rgba(225,240,255,0)')
      polyline(ctx, pts)
      ctx.strokeStyle = g
      ctx.lineWidth = size * 0.8
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke()
      for (let j = 1; j < 7; j++) {
        const q = Math.floor(life * 24 - j * 1.3) / 24
        if (q <= 0) continue
        const b = at(q)
        waterDrop(ctx, b[0] + (hash(q * 91 + i) - 0.5) * size, b[1], size * 0.34 * (1 - j / 9), 1)
      }
      waterDrop(ctx, x, y, size, 1.35)
    }
    ctx.globalAlpha = 1
  },

  snow(p) {
    const { ctx, r, u, t, I } = p
    const flake = spark(ICE)
    const dot = picture('flake', 24, 24, 1, (g) => {
      const f = g.createRadialGradient(12, 12, 0, 12, 12, 12)
      f.addColorStop(0, 'rgba(255,255,255,1)')
      f.addColorStop(0.45, 'rgba(248,252,255,0.95)')
      f.addColorStop(1, 'rgba(225,240,255,0)')
      g.fillStyle = f
      g.fillRect(0, 0, 24, 24)
    })
    const area = clamp((r.w * r.h) / (u * u) / 14000, 0.4, 5)
    const gust = Math.sin(t * 0.33) * 5 + Math.sin(t * 0.81) * 2
    // Far flakes are small and slow, near ones large, fast and out of focus.
    for (const [depth, count, size, speed, alpha] of [
      [0, 80, 0.6, 7, 0.6],
      [1, 44, 1.15, 13, 0.95],
      [2, 9, 4.2, 24, 0.55],
    ]) {
      const n = Math.round(count * area * (0.4 + 0.6 * I))
      for (let i = 0; i < n; i++) {
        const s = i * 2.39 + depth * 71
        const fall = speed * (0.75 + 0.5 * hash(s))
        const H = r.h / u + 10
        const y = (hash(s + 0.3) * H + t * fall) % H
        const x = fract(hash(s + 0.6) + ((gust * (0.4 + depth * 0.4) * t * 0.12 + Math.sin(t * (0.6 + hash(s)) + s) * (1.4 + depth)) * u) / r.w)
        const d = size * (0.7 + 0.6 * hash(s + 0.9)) * u
        ctx.globalAlpha = alpha * (0.45 + 0.55 * I)
        ctx.drawImage(depth === 2 ? flake : dot, r.x + x * r.w - d, r.y + (y - 5) * u - d, d * 2, d * 2)
      }
    }
    ctx.globalAlpha = 1
  },

  frost(p) {
    const { ctx, r, u, t, I } = p
    const wide = r.h > 200 * u
    drawEdge(p, wide ? 'mistWide' : 'mist', wide ? 0.78 : 0.5, 1.6, [214, 234, 250], (0.3 + 0.35 * I) * (0.92 + 0.08 * wave(t, 6)))
    const ice = picture(`ice${u.toFixed(2)}`, r.w, r.h, 1, (g, W, H) => paintIce(g, W, H, u))
    ctx.globalAlpha = 0.45 + 0.55 * I
    ctx.drawImage(ice, r.x, r.y)
    // Glints wander over the crystals.
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 9; i++) {
      const k = t / (1.6 + hash(i)) + hash(i + 4)
      const lap = Math.floor(k)
      const e = frameAt(p, hash(i * 3 + lap), -(1 + 12 * hash(i + lap * 2) ** 2) * u)
      const a = Math.sin(fract(k) * Math.PI) ** 6 * (0.4 + 0.6 * I)
      const s = (2 + 3 * hash(i + lap)) * u
      glowDot(ctx, e.x, e.y, s, ICE, a)
      ctx.fillStyle = rgba(WHITE, a * 0.8)
      ctx.fillRect(e.x - s * 1.2, e.y - 0.15 * u, s * 2.4, 0.3 * u)
      ctx.fillRect(e.x - 0.15 * u, e.y - s * 1.2, 0.3 * u, s * 2.4)
    }
  },

  police(p) {
    const { ctx, r, I } = p
    ctx.globalCompositeOperation = 'lighter'
    const { red, blue } = lightbar(p.t)
    for (const [k, c, x] of [
      [red, [255, 24, 36], r.x],
      [blue, [30, 84, 255], r.x + r.w],
    ]) {
      if (k < 0.01) continue
      // Each lamp throws its light across the map from its own corner.
      const g = ctx.createRadialGradient(x, r.y, 0, x, r.y, r.w * 0.95)
      g.addColorStop(0, rgba(mix(c, WHITE, 0.25), k * (0.35 + 0.5 * I)))
      g.addColorStop(0.18, rgba(c, k * (0.22 + 0.36 * I)))
      g.addColorStop(0.55, rgba(c, k * (0.06 + 0.12 * I)))
      g.addColorStop(1, rgba(c, 0))
      ctx.fillStyle = g
      ctx.fillRect(r.x, r.y, r.w, r.h)
    }
  },

  vignette(p) {
    const { t, I } = p
    drawEdge(p, 'lens', 0.34, 1.5, BLACK, (0.35 + 0.5 * I) * (0.95 + 0.05 * wave(t, 5)))
    drawEdge(p, 'lens2', 0.8, 1.8, BLACK, 0.4 * I)
  },

  shimmer(p) {
    const { ctx, r, u, t, I, cy } = p
    // The pane itself: sky reflected in the upper half and two fixed window reflections.
    const pane = picture('glass', clamp(r.w, 16, 420), clamp(r.h, 12, 300), 1, (g, W, H) => {
      const sky = g.createLinearGradient(0, 0, W * 0.25, H * 0.75)
      sky.addColorStop(0, 'rgba(255,255,255,0.62)')
      sky.addColorStop(0.45, 'rgba(235,245,255,0.16)')
      sky.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = sky
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(W, 0)
      g.lineTo(W, H * 0.16)
      g.quadraticCurveTo(W * 0.5, H * 0.3, 0, H * 0.62)
      g.fill()
      g.fillStyle = 'rgba(255,255,255,0.13)'
      for (const [x, w] of [
        [0.6, 0.1],
        [0.735, 0.035],
      ]) {
        g.beginPath()
        g.moveTo(W * (x + 0.22), 0)
        g.lineTo(W * (x + w + 0.22), 0)
        g.lineTo(W * (x + w), H)
        g.lineTo(W * x, H)
        g.fill()
      }
    })
    ctx.globalAlpha = 0.22 + 0.42 * I
    ctx.drawImage(pane, r.x, r.y, r.w, r.h)
    ctx.globalAlpha = 1
    // A light passes behind the camera: soft band with a slight prismatic fringe.
    const k = fract(t / 4.2)
    if (k < 0.5) {
      const go = smooth(k / 0.5)
      const bw = r.w * 0.24
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.translate(lerp(r.x - r.w * 0.45, r.x + r.w * 1.45, go), cy)
      ctx.transform(1, 0, -0.45, 1, 0, 0)
      const g = ctx.createLinearGradient(-bw, 0, bw, 0)
      const a = 0.12 + 0.3 * I
      g.addColorStop(0, 'rgba(255,255,255,0)')
      g.addColorStop(0.3, rgba([120, 190, 255], a * 0.22))
      g.addColorStop(0.46, rgba(WHITE, a * 0.75))
      g.addColorStop(0.5, rgba(WHITE, a * 1.3))
      g.addColorStop(0.54, rgba(WHITE, a * 0.75))
      g.addColorStop(0.7, rgba([255, 190, 140], a * 0.22))
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(-bw, -r.h, bw * 2, r.h * 2)
      ctx.restore()
    }
    // Polished edge: lit from the top left, shaded at the bottom right.
    const edge = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h)
    edge.addColorStop(0, rgba(WHITE, 0.5 + 0.4 * I))
    edge.addColorStop(0.35, rgba(WHITE, 0.08))
    edge.addColorStop(0.7, rgba(BLACK, 0.2))
    edge.addColorStop(1, rgba(BLACK, 0.45))
    ctx.strokeStyle = edge
    ctx.lineWidth = 1.5 * u
    framePath(p, -0.4 * u)
    ctx.stroke()
  },

  scanlines(p) {
    const { ctx, r, u, t, I } = p
    const gap = Math.max(3, Math.round(1.35 * u))
    // Aperture grille and dark lines, baked at full resolution.
    const mask = picture(`crt${gap}`, r.w, r.h + gap, 1, (g, W, H) => {
      const img = g.createImageData(3 * 2, gap)
      for (let y = 0; y < gap; y++)
        for (let x = 0; x < 6; x++) {
          const i = (y * 6 + x) * 4
          const lit = Math.sin(((y + 0.5) / gap) * Math.PI)
          const ch = Math.floor(x / 2)
          img.data[i + ch] = 70 * lit
          img.data[i + 3] = 255 * (1 - lit) ** 1.2 * 0.85 + 26
        }
      const tile = picture(`crtTile${gap}`, 6, gap, 1, (q) => q.putImageData(img, 0, 0))
      g.fillStyle = g.createPattern(tile, 'repeat') || 'transparent'
      g.fillRect(0, 0, W, H)
    })
    ctx.globalAlpha = 0.22 + 0.42 * I
    ctx.drawImage(mask, r.x, r.y - gap + ((t * 5) % gap))
    ctx.globalAlpha = 1
    // Bulging tube: corners fall into shadow.
    drawEdge(p, 'crt', 0.7, 1.3, BLACK, 0.35 + 0.35 * I)
    ctx.globalCompositeOperation = 'lighter'
    fillMap(p, p.light, 0.018 * I * (0.5 + noise1(t * 24, 6)))
    // Mains hum rolls a brighter band down the screen, darker just behind it.
    const by = r.y + (1.4 * fract(t / 4.6) - 0.2) * r.h
    const bh = 15 * u
    const band = ctx.createLinearGradient(0, by - bh, 0, by + bh * 0.4)
    band.addColorStop(0, rgba(p.light, 0))
    band.addColorStop(0.75, rgba(p.light, 0.05 + 0.1 * I))
    band.addColorStop(0.93, rgba(WHITE, 0.1 + 0.16 * I))
    band.addColorStop(1, rgba(p.light, 0))
    ctx.fillStyle = band
    ctx.fillRect(r.x, by - bh, r.w, bh * 1.4)
  },

  vhs(p) {
    const { ctx, r, u, t, I } = p
    grain(p, 0.07 + 0.13 * I, Math.max(1, u * 0.7))
    ctx.globalCompositeOperation = 'lighter'
    // Smeared chroma: warm on one side, cool on the other.
    const chroma = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0)
    chroma.addColorStop(0, rgba([255, 40, 90], 0.1 + 0.14 * I))
    chroma.addColorStop(0.3, rgba([255, 40, 90], 0))
    chroma.addColorStop(0.7, rgba([30, 120, 255], 0))
    chroma.addColorStop(1, rgba([30, 120, 255], 0.1 + 0.14 * I))
    ctx.fillStyle = chroma
    ctx.fillRect(r.x, r.y, r.w, r.h)
    // Tracking error: a torn band of white dropouts that wanders and sometimes jumps.
    const f = Math.floor(t * 24)
    const roll = fract(t / 6.5 + 0.12 * Math.floor(noise1(t * 0.7, 9) * 3))
    for (const [y0, h, k] of [
      [r.y + (1.25 * roll - 0.12) * r.h, 9 * u, 1],
      [r.y + r.h - 5.5 * u, 5 * u, 0.8],
    ]) {
      const wash = ctx.createLinearGradient(0, y0, 0, y0 + h)
      wash.addColorStop(0, rgba(WHITE, 0))
      wash.addColorStop(0.5, rgba([190, 200, 215], (0.12 + 0.16 * I) * k))
      wash.addColorStop(1, rgba(WHITE, 0))
      ctx.fillStyle = wash
      ctx.fillRect(r.x, y0, r.w, h)
      for (let i = 0; i < 26; i++) {
        const s = f * 1.3 + i * 4.7 + y0 * 0.01
        const len = (2 + 34 * hash(s + 1) ** 3) * u
        ctx.fillStyle = rgba(WHITE, (0.25 + 0.65 * I) * hash(s + 3) * k)
        ctx.fillRect(r.x + hash(s) * r.w - len / 2, y0 + hash(s + 2) * h, len, Math.max(1, (0.35 + 0.5 * hash(s + 4)) * u))
      }
    }
    ctx.globalCompositeOperation = 'source-over'
    // Camcorder display.
    const size = Math.max(6, 7 * u)
    ctx.font = `bold ${size}px "OCR A Extended", Consolas, "DejaVu Sans Mono", monospace`
    ctx.textBaseline = 'top'
    ctx.textAlign = 'left'
    const jitter = hash(f) > 0.93 ? 0.7 * u : 0
    for (const [dx, c] of [
      [-0.6 * u, [255, 60, 90]],
      [0.6 * u, [60, 200, 255]],
      [0, WHITE],
    ]) {
      ctx.fillStyle = rgba(c, dx ? 0.4 : 0.85)
      ctx.fillText('REC', r.x + 11 * u + dx + jitter, r.y + 5 * u)
    }
    if (fract(t / 1.2) < 0.6) {
      ctx.fillStyle = 'rgba(255,38,48,0.95)'
      ctx.beginPath()
      ctx.arc(r.x + 7 * u, r.y + 5 * u + size * 0.44, 2 * u, 0, TAU)
      ctx.fill()
    }
  },

  glitch(p) {
    const s = p.glitch
    if (!s) return
    const { ctx, r, u, I } = p
    const RED = [255, 28, 84]
    const CYAN = [0, 232, 255]
    const n = 5 + Math.floor(hash(s.seed) * 6)
    for (let i = 0; i < n; i++) {
      const q = s.seed * 1.3 + i * 5.1
      const y = r.y + hash(q) * r.h
      const h = (0.8 + 9 * hash(q + 1) ** 3) * u
      const dx = (hash(q + 2) - 0.5) * 26 * u * s.k
      const w = r.w * (0.35 + 0.65 * hash(q + 3))
      const x = r.x + hash(q + 4) * (r.w - w) + dx
      // The displaced strip leaves a dark gap, with its channels pulled apart on top.
      ctx.fillStyle = rgba(BLACK, 0.32 * I * s.k)
      ctx.fillRect(r.x, y, r.w, h)
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = rgba(RED, (0.2 + 0.4 * I) * s.k)
      ctx.fillRect(x - 2.4 * u * s.k, y, w, h)
      ctx.fillStyle = rgba(CYAN, (0.2 + 0.4 * I) * s.k)
      ctx.fillRect(x + 2.4 * u * s.k, y, w, h)
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = rgba(BLACK, 0.3)
      for (let l = y; l < y + h; l += Math.max(2, 0.9 * u)) ctx.fillRect(x, l, w, Math.max(1, 0.3 * u))
    }
    // Compression blocks.
    ctx.globalCompositeOperation = 'lighter'
    const cell = 3.4 * u
    for (let i = 0; i < 16; i++) {
      const q = s.seed * 0.7 + i * 3.3
      const bx = Math.floor((hash(q) * r.w) / cell) * cell
      const by = Math.floor((hash(Math.floor(i / 4) + s.seed) * r.h) / cell) * cell
      ctx.fillStyle = rgba([RED, CYAN, p.light, p.c][i % 4], (0.12 + 0.4 * I) * hash(q + 2) * s.k)
      ctx.fillRect(r.x + bx, r.y + by, cell * (1 + Math.floor(hash(q + 5) * 4)), cell)
    }
    ctx.fillStyle = rgba(WHITE, (0.4 + 0.5 * I) * s.k)
    ctx.fillRect(r.x, r.y + hash(s.seed + 0.7) * r.h, r.w, Math.max(1, 0.5 * u))
  },

  flicker(p) {
    const k = p.flick
    if (k <= 0) return
    fillMap(p, BLACK, 0.78 * k)
    if (k > 0.3) grain(p, (k - 0.3) * 0.7, Math.max(1, p.u))
    // The tube flares as the picture comes back.
    if (k > 0.04 && k < 0.2) {
      p.ctx.globalCompositeOperation = 'lighter'
      fillMap(p, p.light, 0.09 * p.I)
    }
  },
}

const around = {
  breathe(p) {
    const { ctx, u, t, I } = p
    ctx.globalCompositeOperation = 'lighter'
    // Slow in, brief hold, slower out.
    const q = fract(t / 4)
    const k = q < 0.42 ? smooth(q / 0.42) : 1 - smooth(clamp((q - 0.5) / 0.5, 0, 1))
    haloColor(p, 14, 2.4, p.c, (0.25 + 0.6 * I) * (0.35 + 0.65 * k), 7 * k * u)
    haloColor(p, 6, 1.8, p.c, (0.3 + 0.55 * I) * (0.45 + 0.55 * k), 2.2 * k * u)
    ctx.strokeStyle = rgba(p.light, (0.3 + 0.5 * I) * (0.5 + 0.5 * k))
    ctx.lineWidth = Math.max(1, 0.6 * u)
    framePath(p, 0.6 * u)
    ctx.stroke()
  },

  glow(p) {
    const { ctx, u, t, I } = p
    ctx.globalCompositeOperation = 'lighter'
    // Mains hum, plus the short dips of a real tube.
    const dip = hash(Math.floor(t * 14)) > 0.965 ? 0.72 : 1
    const k = (0.95 + 0.05 * Math.sin(t * 9)) * dip
    haloColor(p, 15, 2.6, p.c, (0.3 + 0.5 * I) * k)
    haloColor(p, 5, 2, p.c, (0.35 + 0.45 * I) * k)
    ctx.globalCompositeOperation = 'source-over'
    framePath(p, u)
    ctx.strokeStyle = rgba(mix(p.c, BLACK, 0.25), 0.9)
    ctx.lineWidth = 2.3 * u
    ctx.stroke()
    ctx.strokeStyle = rgba(mix(p.c, WHITE, 0.22), k)
    ctx.lineWidth = 1.7 * u
    ctx.stroke()
    ctx.strokeStyle = rgba(p.hot, 0.95 * k)
    ctx.lineWidth = Math.max(1, 0.75 * u)
    ctx.stroke()
    // Gas in the tube is never perfectly even: brighter zones drift around it.
    const gas = conic(
      ctx,
      t * 0.7,
      p.cx,
      p.cy,
      [0, 0.12, 0.3, 0.46, 0.62, 0.8, 1].map((s, i) => [s, rgba(WHITE, i % 2 ? 0.75 * k : 0)]),
    )
    if (gas) {
      ctx.strokeStyle = gas
      ctx.lineWidth = Math.max(1, 0.9 * u)
      ctx.stroke()
    }
  },

  hue(p) {
    const { ctx, u, t, I } = p
    ctx.globalCompositeOperation = 'lighter'
    const stops = (alpha) => [0, 1, 2, 3, 4, 5, 6].map((i) => [i / 6, rgba(hslRgb(i * 60, 1, 0.56), alpha)])
    const turn = t * 0.9
    const step = Math.floor(turn * 14) / 14
    const ring = (g, w, h) => conic(g, step, w / 2, h / 2, stops(1)) || rgba(p.c, 1)
      const mask = haloMask(p, 9, 2.6)
    const pad = FX_BLEED_UNITS * u
    ctx.globalAlpha = (0.4 + 0.55 * I) * fade
    ctx.drawImage(tinted('hueRing', mask, step, ring), p.r.x - pad, p.r.y - pad, p.r.w + pad * 2, p.r.h + pad * 2)
    ctx.globalAlpha = fade
    ctx.globalCompositeOperation = 'source-over'
    framePath(p, u)
    ctx.strokeStyle = conic(ctx, turn, p.cx, p.cy, stops(0.95)) || rgba(p.c, 0.95)
    ctx.lineWidth = 1.9 * u
    ctx.stroke()
    ctx.strokeStyle = rgba(WHITE, 0.5 + 0.3 * I)
    ctx.lineWidth = Math.max(0.8, 0.5 * u)
    ctx.stroke()
  },

  pulse(p) {
    const { ctx, u, t, I } = p
    const k = fract(t / 1.9)
    // The frame rings when the wave from the player reaches it.
    const hit = ramp(0.24, 0.32, k) * Math.exp(-Math.max(0, k - 0.32) * 5.5)
    ctx.globalCompositeOperation = 'lighter'
    haloColor(p, 13, 2.8, p.c, (0.35 + 0.65 * I) * hit, 3 * hit * u)
    haloColor(p, 5, 2, p.c, (0.35 + 0.65 * I) * hit)
    ctx.strokeStyle = rgba(mix(p.c, WHITE, 0.2 + 0.7 * hit), 0.22 + 0.75 * hit)
    ctx.lineWidth = (0.8 + 0.9 * hit) * u
    framePath(p, 0.8 * u)
    ctx.stroke()
  },

  heartbeat(p) {
    const { ctx, u, t, I } = p
    const k = beat(t, 1.15)
    ctx.globalCompositeOperation = 'lighter'
    haloColor(p, 12, 2.6, p.c, (0.3 + 0.6 * I) * (0.14 + 0.86 * k), 2.5 * k * u)
    ctx.strokeStyle = rgba(mix(p.c, WHITE, 0.12 + 0.55 * k), 0.4 + 0.55 * k)
    ctx.lineWidth = (0.8 + 0.5 * k) * u
    framePath(p, 0.9 * u)
    ctx.stroke()
  },

  hologram(p) {
    const { ctx, u, t, I } = p
    const hum = 0.7 + 0.3 * noise1(t * 9, 1)
    ctx.globalCompositeOperation = 'lighter'
    haloColor(p, 8, 1.6, p.c, (0.25 + 0.45 * I) * hum)
    for (const [dx, c, a] of [
      [-0.7, [255, 60, 140], 0.35],
      [0.7, [40, 230, 255], 0.35],
      [0, p.light, 0.85],
    ]) {
      ctx.save()
      ctx.translate(dx * u, 0)
      ctx.strokeStyle = rgba(c, a * hum)
      ctx.lineWidth = Math.max(0.8, 0.6 * u)
      framePath(p, 0.6 * u)
      ctx.stroke()
      ctx.restore()
    }
  },

  police(p) {
    const { ctx, I } = p
    const { red, blue } = lightbar(p.t)
    ctx.globalCompositeOperation = 'lighter'
    const half = (c, right) => (g, w) => {
      const f = g.createLinearGradient(right ? w : 0, 0, right ? 0 : w, 0)
      f.addColorStop(0, rgba(c, 1))
      f.addColorStop(0.42, rgba(c, 0.75))
      f.addColorStop(0.62, rgba(c, 0))
      return f
    }
    drawHalo(p, 14, 3.4, 'red', half([255, 20, 34], false), red * (0.55 + 0.45 * I))
    drawHalo(p, 14, 3.4, 'blue', half([28, 80, 255], true), blue * (0.55 + 0.45 * I))
    drawHalo(p, 4, 2.6, 'red', half([255, 70, 80], false), red * (0.6 + 0.4 * I))
    drawHalo(p, 4, 2.6, 'blue', half([80, 140, 255], true), blue * (0.6 + 0.4 * I))
  },

  fire(p) {
    const { ctx, r, u, t, I } = p
    ctx.globalCompositeOperation = 'lighter'
    const lit = (g, w, h) => {
      const f = g.createLinearGradient(0, h, 0, 0)
      f.addColorStop(0, 'rgba(255,110,24,1)')
      f.addColorStop(0.5, 'rgba(255,70,10,0.45)')
      f.addColorStop(1, 'rgba(255,50,0,0)')
      return f
    }
    drawHalo(p, 13, 3, 'fire', lit, (0.4 + 0.5 * I) * (0.75 + 0.25 * noise1(t * 8, 2)))
    // Embers ride the updraft out of the frame and cool on the way.
    const n = Math.round((14 + 20 * I) * clamp(r.w / (190 * u), 0.7, 3))
    for (let i = 0; i < n; i++) {
      const life = 1.5 + 1.9 * hash(i + 31)
      const k = t / life + hash(i + 32)
      const lap = Math.floor(k)
      const q = k - lap
      const x = r.x + hash(i * 5 + lap) * r.w + (noise1(t * 1.4 + i * 7, i) - 0.5) * 20 * u * q
      const y = r.y + r.h - (0.05 + 0.95 * q) * (r.h + 22 * u) * (0.55 + 0.45 * hash(i + lap))
      const c = mix([255, 196, 96], [255, 60, 12], q)
      glowDot(ctx, x, y, (1.1 + 1.5 * hash(i + 33)) * u * (1 - 0.5 * q), c, (1 - q) ** 0.7 * ramp(0, 0.08, q) * (0.6 + 0.4 * hash(Math.floor(t * 20) + i)))
    }
  },

  snow(p) {
    const { ctx, r, u, I } = p
    // Settled snow on the top edge.
    const h = 7 * u
    const cap = picture(`cap${u.toFixed(2)}`, r.w + 6 * u, h, 1, (g, W, H) => {
      const top = (x) => H * (0.6 - 0.34 * noise1(x / (9 * u), 5) - 0.16 * noise1(x / (3.4 * u), 6)) + H * 0.36 * (ramp(0.965, 1, x / W) + ramp(0.965, 1, 1 - x / W))
      g.beginPath()
      g.moveTo(0, H * 0.94)
      for (let x = 0; x <= W; x += 1) g.lineTo(x, top(x))
      g.lineTo(W, H * 0.94)
      for (let x = W; x >= 0; x -= 1) g.lineTo(x, H * (0.9 - 0.18 * noise1(x / (2.6 * u), 8)))
      g.closePath()
      const f = g.createLinearGradient(0, H * 0.1, 0, H * 0.95)
      f.addColorStop(0, '#ffffff')
      f.addColorStop(0.55, '#eef5fd')
      f.addColorStop(1, '#a9c1dc')
      g.fillStyle = f
      g.fill()
    })
    ctx.globalAlpha = (0.75 + 0.25 * I) * fade
    ctx.drawImage(cap, r.x - 3 * u, r.y - h * 0.72)
    ctx.globalAlpha = fade
  },

  frost(p) {
    p.ctx.globalCompositeOperation = 'lighter'
    haloColor(p, 7, 1.8, [150, 205, 255], 0.3 + 0.35 * p.I)
  },

  tactical(p) {
    const { ctx, u, I } = p
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = rgba(p.c, 0.3 + 0.4 * I)
    ctx.lineWidth = Math.max(0.8, 0.5 * u)
    framePath(p, 0.8 * u)
    ctx.stroke()
  },

  plasma(p) {
    const { ctx, u, t, I } = p
    ctx.globalCompositeOperation = 'lighter'
    haloColor(p, 11, 2.6, p.c, 0.3 + 0.45 * I)
    const N = 150
    for (const [seed, c, amp, speed, w] of [
      [1, p.c, 3.4, 0.9, 1],
      [2, p.c2, 3, -0.7, 0.85],
      [3, mix(p.c, p.c2, 0.5), 1.8, 1.5, 0.5],
    ]) {
      const pts = []
      for (let i = 0; i <= N; i++) {
        const k = (i % N) / N
        // Whole numbers of waves around the frame, so the loop closes on itself.
        const d =
          Math.sin(k * TAU * (5 + seed * 2) + t * 2.1 * speed) * 0.42 +
          Math.sin(k * TAU * (11 + seed * 3) - t * 3.4 * speed + seed) * 0.33 +
          Math.sin(k * TAU * (23 + seed) + t * 5.2 * speed) * 0.25
        const e = frameAt(p, k, 1.6 * u)
        const off = d * amp * u * (0.5 + 0.7 * I)
        pts.push([e.x + e.nx * off, e.y + e.ny * off])
      }
      polyline(ctx, pts)
      ctx.closePath()
      lightStroke(ctx, c, w * u, 0.45 + 0.45 * I)
    }
  },

  comet(p) {
    const { ctx, u, t, I } = p
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = rgba(p.c, 0.16 + 0.12 * I)
    ctx.lineWidth = Math.max(0.8, 0.6 * u)
    framePath(p, u)
    ctx.stroke()
    const tail = 0.32
    const N = 64
    ctx.lineCap = 'butt'
    ctx.lineJoin = 'miter'
    for (let c = 0; c < 2; c++) {
      const color = c ? p.c2 : p.c
      const head = t / 4.2 + c / 2
      let prev = frameAt(p, head, u)
      for (let i = 1; i <= N; i++) {
        const k = i / N
        const next = frameAt(p, head - tail * k, u)
        const a = (1 - k) ** 1.8 * (0.5 + 0.5 * I)
        // A step never cuts a corner: the short side gets its own corner point.
        const turned = prev.nx !== next.nx
        for (const [w, white, alpha] of [
          [6, 0, 0.13],
          [2.6, 0.15, 0.45],
          [1, 0.85, 1],
        ]) {
          ctx.strokeStyle = rgba(mix(color, WHITE, white * (1 - k)), a * alpha)
          ctx.lineWidth = Math.max(0.7, w * u * (1 - 0.65 * k))
          ctx.beginPath()
          ctx.moveTo(prev.x, prev.y)
          if (turned) ctx.lineTo(prev.nx ? prev.x : next.x, prev.nx ? next.y : prev.y)
          ctx.lineTo(next.x, next.y)
          ctx.stroke()
        }
        prev = next
      }
      const h = frameAt(p, head, u)
      glowDot(ctx, h.x, h.y, 17 * u, color, 0.5 + 0.5 * I)
      glowDot(ctx, h.x, h.y, 6 * u, mix(color, WHITE, 0.6), 1)
      // Sparks shed by the head drift away and die.
      for (let i = 0; i < 16; i++) {
        const k = t / 0.75 + i / 16
        const lap = Math.floor(k)
        const q = k - lap
        const born = frameAt(p, head - (q * 0.75) / 4.2, u)
        const s = lap * 16 + i + c * 500
        const out = (2 + 13 * hash(s)) * u * q
        const side = (hash(s + 0.5) - 0.5) * 10 * u * q
        const sign = hash(s + 0.8) > 0.35 ? 1 : -1
        glowDot(ctx, born.x + born.nx * out * sign - born.ny * side, born.y + born.ny * out * sign + born.nx * side + 5 * u * q * q, (1.5 - q) * 1.3 * u, color, (1 - q) ** 1.5)
      }
    }
  },

  electric(p) {
    const { ctx, u, t, I } = p
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = rgba(p.c, 0.25 + 0.2 * I)
    ctx.lineWidth = Math.max(0.8, 0.7 * u)
    framePath(p, 0.8 * u)
    ctx.stroke()
    const arcs = 4
    let flash = 0
    for (let i = 0; i < arcs; i++) {
      const slot = t / (0.52 + 0.14 * i) + i * 0.37
      const lap = Math.floor(slot)
      const life = slot - lap
      if (hash(lap * 3.1 + i) < 0.2) continue
      const k = (1 - life ** 3) * (0.55 + 0.45 * hash(Math.floor(t * 28) + i))
      flash = Math.max(flash, k)
      const from = hash(lap + i * 11) + life * 0.05
      const span = 0.1 + 0.17 * hash(lap + i * 7)
      // The bolt keeps its route for a few frames, then jumps to a new one.
      const seed = lap * 13 + i * 71 + Math.floor(life * 6) * 5
      const pts = boltAlongFrame(p, from, span, 6.5 * u, seed)
      polyline(ctx, pts)
      lightStroke(ctx, p.c, 1.25 * u, k * (0.65 + 0.35 * I))
      for (let b = 0; b < 3; b++) {
        const at = pts[Math.floor((0.15 + 0.7 * hash(seed + b)) * (pts.length - 1))]
        const ang = hash(seed + b * 3) * TAU
        polyline(ctx, boltTo(at, [at[0] + Math.cos(ang) * (7 + 12 * hash(seed + b * 5)) * u, at[1] + Math.sin(ang) * (7 + 8 * hash(seed + b * 5)) * u], 3 * u, seed + b * 9))
        lightStroke(ctx, p.c, 0.6 * u, k * (0.5 + 0.4 * I))
      }
      for (const e of [pts[0], pts[pts.length - 1]]) glowDot(ctx, e[0], e[1], 11 * u, p.c, k * (0.6 + 0.4 * I))
    }
    haloColor(p, 12, 2.4, p.c, (0.14 + 0.5 * flash) * (0.4 + 0.6 * I))
  },

  glitch(p) {
    const s = p.glitch
    if (!s) return
    const { ctx, u, I } = p
    ctx.globalCompositeOperation = 'lighter'
    for (const [dx, c] of [
      [-2.6, [255, 28, 84]],
      [2.6, [0, 232, 255]],
    ]) {
      ctx.save()
      ctx.translate(dx * u * s.k, (hash(s.seed + dx) - 0.5) * 2 * u)
      ctx.strokeStyle = rgba(c, (0.4 + 0.5 * I) * s.k)
      ctx.lineWidth = Math.max(1, 0.9 * u)
      framePath(p, u)
      ctx.stroke()
      ctx.restore()
    }
  },
}

/** One stretch of the ECG trace, `age` 0 (just written) to 1 (about to be overwritten). */
function traceSegment(p, age) {
  lightStroke(p.ctx, p.c, 0.85 * p.u, (1 - age) ** 1.3 * (0.5 + 0.5 * p.I))
}

/** Red and blue lamp levels: each side fires two quick flashes, then hands over. */
function lightbar(t) {
  const lamp = (k) => {
    if (k > 0.5) return 0
    const flash = (c) => Math.exp(-Math.max(0, k - c) * 17) * ramp(c - 0.02, c + 0.01, k)
    return Math.max(flash(0.03), flash(0.24))
  }
  const k = fract(t / 1.05)
  return { red: lamp(k), blue: lamp(fract(k + 0.5)) }
}

/** A bead of water: refracted dark top, bright bottom crescent and a sharp highlight. */
function waterDrop(g, x, y, s, stretch) {
  if (s < 0.35) return
  const h = s * stretch
  g.save()
  g.translate(x, y)
  g.scale(s, h)
  if (s < 1.2) {
    g.fillStyle = 'rgba(232,244,255,0.42)'
    g.beginPath()
    g.arc(0, 0, 1, 0, TAU)
    g.fill()
  } else {
    const body = g.createLinearGradient(0, -1, 0, 1)
    body.addColorStop(0, 'rgba(8,16,28,0.55)')
    body.addColorStop(0.5, 'rgba(120,150,180,0.16)')
    body.addColorStop(1, 'rgba(240,249,255,0.72)')
    g.fillStyle = body
    g.beginPath()
    g.arc(0, 0, 1, 0, TAU)
    g.fill()
    g.lineWidth = 0.16
    g.strokeStyle = 'rgba(10,18,30,0.35)'
    g.stroke()
    g.fillStyle = 'rgba(255,255,255,0.95)'
    g.beginPath()
    g.ellipse(-0.34, -0.42, 0.24, 0.15, -0.6, 0, TAU)
    g.fill()
  }
  g.restore()
}

/** Ice ferns growing inwards from the edges, denser in the corners. */
function paintIce(g, W, H, u) {
  g.lineCap = 'round'
  const branch = (x, y, ang, len, width, depth, seed) => {
    const steps = 5
    let px = x
    let py = y
    let a = ang
    for (let i = 0; i < steps; i++) {
      a += (hash(seed + i) - 0.5) * 0.42
      const nx = px + (Math.cos(a) * len) / steps
      const ny = py + (Math.sin(a) * len) / steps
      g.strokeStyle = `rgba(236,247,255,${(0.75 * (1 - (i / steps) * 0.7)).toFixed(3)})`
      g.lineWidth = Math.max(0.45, width * (1 - i / steps))
      g.beginPath()
      g.moveTo(px, py)
      g.lineTo(nx, ny)
      g.stroke()
      if (depth > 0)
        for (const side of [-1, 1]) branch(nx, ny, a + side * (0.7 + 0.5 * hash(seed + i * 3 + side)), len * (0.2 + 0.32 * hash(seed + i * 7 + side)) * (1 - (i / steps) * 0.7), width * 0.6, depth - 1, seed * 1.7 + i * 5 + side)
      px = nx
      py = ny
    }
  }
  const per = 2 * (W + H)
  const n = Math.round(per / (7 * u))
  for (let i = 0; i < n; i++) {
    let s = ((i + 0.8 * hash(i + 90)) / n) * per
    let x = 0
    let y = 0
    let ang = 0
    if (s < W) [x, y, ang] = [s, 0, Math.PI / 2]
    else if ((s -= W) < H) [x, y, ang] = [W, s, Math.PI]
    else if ((s -= H) < W) [x, y, ang] = [W - s, H, -Math.PI / 2]
    else [x, y, ang] = [0, H - (s - W), 0]
    // Distance to the nearest corner decides how far the ice has spread.
    const corner = Math.min(Math.hypot(x, y), Math.hypot(W - x, y), Math.hypot(x, H - y), Math.hypot(W - x, H - y))
    const reach = 1 - 0.62 * clamp(corner / (0.5 * Math.min(W, H)), 0, 1)
    const aim = Math.atan2(H / 2 - y, W / 2 - x)
    const lean = (hash(i + 40) - 0.5) * 1.1
    branch(x, y, lerp(ang, aim, Math.abs(aim - ang) < Math.PI ? 0.5 : 0) + lean, (6 + 30 * hash(i + 12) ** 1.6) * u * reach, 0.6 * u, 2, i * 7.3 + 1)
  }
}

function boltAlongFrame(p, from, span, amp, seed) {
  const n = 26
  const pts = []
  for (let i = 0; i <= n; i++) {
    const k = i / n
    const e = frameAt(p, from + span * k, 0.8 * p.u)
    const env = Math.sin(k * Math.PI) ** 0.6
    const d = ((hash(seed + Math.floor(i / 4)) - 0.5) * 1.1 + (hash(seed * 1.3 + i) - 0.5) * 0.9) * amp * env
    pts.push([e.x + e.nx * d, e.y + e.ny * d])
  }
  return pts
}

function boltTo(a, b, amp, seed) {
  const pts = []
  for (let i = 0; i <= 6; i++) {
    const k = i / 6
    const d = i ? (hash(seed + i) - 0.5) * amp : 0
    pts.push([lerp(a[0], b[0], k) + d, lerp(a[1], b[1], k) + (i ? (hash(seed + i * 2.3) - 0.5) * amp : 0)])
  }
  return pts
}

/** Paint order: tints and matter first, light on top, lens and signal faults last. */
const INSIDE_ORDER = ['nightvision', 'hologram', 'matrix', 'smoke', 'fire', 'hue', 'pulse', 'heartbeat', 'radar', 'ripple', 'tactical', 'police', 'snow', 'rain', 'frost', 'vignette', 'shimmer', 'scanlines', 'vhs', 'glitch', 'flicker']
const AROUND_ORDER = ['police', 'fire', 'frost', 'breathe', 'pulse', 'heartbeat', 'hologram', 'glow', 'hue', 'plasma', 'comet', 'electric', 'tactical', 'snow', 'glitch']

/**
 * Paints the selected effects over a map surface occupying `r` ({ x, y, w, h } in
 * canvas pixels): the radar, the expanded radar or the pause menu map. Inner
 * effects are clipped to it; frame effects bleed around it.
 *
 * @param fx { ids: string[], intensity: 0–1, speed: 0.25–3, color: '#rrggbb',
 *   color2?: '#rrggbb', amounts?: { [id]: 0–1.5 } }
 * @param seconds Elapsed wall-clock time; the speed setting is applied here.
 * @param unit Pixels per effect unit (line widths, glows); 1% of `r.h` by default.
 */
export function paintRadarFx(ctx, fx, seconds, r, unit) {
  const ids = (fx && fx.ids) || []
  if (!ids.length || !(r.w >= 4) || !(r.h >= 4)) return
  const on = (id) => ids.indexOf(id) >= 0
  const strength = clamp(Number(fx.intensity) || 0, 0, 1)
  const amounts = fx.amounts || {}
  const amount = (id) => {
    const a = Number(amounts[id])
    return amounts[id] === undefined || !isFinite(a) ? 1 : clamp(a, 0, 1.5)
  }
  // Frame timestamps can predate the caller's start time by a frame; never run backwards.
  const t = Math.max(0, Number(seconds) || 0) * clamp(Number(fx.speed) || 1, 0.25, 3)
  const u = unit > 0 ? unit : r.h / 100
  let c = hexRgb(fx.color, [236, 72, 153])
  let c2 = hexRgb(fx.color2, [34, 211, 238])
  if (on('hue')) {
    const turn = (t * 45) % 360
    c = rotateHue(c, turn)
    c2 = rotateHue(c2, turn)
  }
  const flick = on('flicker') ? flickerAmount(t) * clamp(strength * amount('flicker'), 0, 1) : 0
  const p = {
    ctx,
    r,
    u,
    t,
    I: strength,
    c,
    c2,
    light: mix(c, WHITE, 0.55),
    hot: mix(c, WHITE, 0.88),
    cx: r.x + r.w / 2,
    cy: r.y + r.h / 2,
    corner: 1.2 * u,
    diag: Math.hypot(r.w, r.h),
    flick,
    glitch: on('glitch') ? glitchState(t) : null,
  }
  const run = (layer, order) => {
    for (const id of order) {
      if (!on(id) || !layer[id]) continue
      p.I = clamp(strength * amount(id), 0, 1)
      if (p.I <= 0) continue
      ctx.save()
      ctx.globalAlpha = fade
      layer[id](p)
      ctx.restore()
    }
  }

  fade = 1
  ctx.save()
  rrect(ctx, r.x, r.y, r.w, r.h, p.corner)
  ctx.clip()
  run(inside, INSIDE_ORDER)
  ctx.restore()

  // Glows and frames drop out with the signal and shake with it.
  ctx.save()
  if (p.glitch) ctx.translate((hash(p.glitch.seed + 0.3) - 0.5) * 5 * u * strength * p.glitch.k, 0)
  fade = 1 - 0.85 * flick
  run(around, AROUND_ORDER)
  fade = 1
  ctx.restore()
}
