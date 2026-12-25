import JSZip from 'jszip'
import { ddsToCanvas } from './dds'
import { encodeTexture } from './gta/dxt'
import type { TextureDef } from './gta/drawable'
import { buildYtd, dropMips, readYtd, type YtdTexture } from './gta/ytd'
import { canDecodeTexture, textureToCanvas } from './gta/ytdImage'
import { formatBytes, slugify } from './utils'

export type OptimizePreset = 'quality' | 'balanced' | 'small'

/** Largest side a texture may keep with each preset. */
export const PRESET_SIDE: Record<OptimizePreset, number> = { quality: 2048, balanced: 1024, small: 512 }

/** Per-texture override of the preset: a largest side, or `original` to leave the texture alone. */
export type TextureLimit = number | 'original'

export interface TextureItem {
  id: string
  name: string
  /** The .ytd the texture came from; null for loose images, which are packed together. */
  pack: string | null
  width: number
  height: number
  format: string
  /** Size of the pixels as they came: in the .ytd, or the image file. */
  originalBytes: number
  previewUrl: string
  source: { ytd: YtdTexture } | { image: HTMLCanvasElement }
  limit?: TextureLimit
  /** What the exported .ytd will hold. */
  output?: { texture: TextureDef; format: string; bytes: number; note?: string }
}

export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024
const MAX_SIDE = 4096
const PREVIEW_SIDE = 512
/** The game streams bigger dictionaries poorly; FiveM warns about them. */
export const STREAM_WARNING_BYTES = 16 * 1024 * 1024

const IMAGE_RE = /\.(png|jpe?g|webp|dds)$/i

/** Lets the browser paint between textures. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve))

function preview(canvas: HTMLCanvasElement) {
  const scale = Math.min(1, PREVIEW_SIDE / Math.max(canvas.width, canvas.height))
  if (scale === 1) return canvas.toDataURL('image/png')
  return resize(canvas, Math.max(1, Math.round(canvas.width * scale)), Math.max(1, Math.round(canvas.height * scale))).toDataURL('image/png')
}

function resize(source: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, width, height)
  return canvas
}

let nextId = 0

function fromYtd(file: Uint8Array, pack: string): TextureItem[] {
  return readYtd(file).map((ytd) => ({
    id: `t${++nextId}`,
    name: ytd.name,
    pack,
    width: ytd.width,
    height: ytd.height,
    format: ytd.formatName,
    originalBytes: ytd.data.length,
    previewUrl: canDecodeTexture(ytd) ? preview(textureToCanvas(ytd, PREVIEW_SIDE)) : '',
    source: { ytd },
  }))
}

async function fromImage(blob: Blob, name: string): Promise<TextureItem> {
  let image: HTMLCanvasElement
  if (/\.dds$/i.test(name)) image = ddsToCanvas(await blob.arrayBuffer()).canvas
  else {
    const bitmap = await createImageBitmap(blob)
    image = resize(bitmap, bitmap.width, bitmap.height)
    bitmap.close()
  }
  return {
    id: `t${++nextId}`,
    name: name.replace(/\.[^.]+$/, ''),
    pack: null,
    width: image.width,
    height: image.height,
    format: name.split('.').pop()!.toUpperCase(),
    originalBytes: blob.size,
    previewUrl: preview(image),
    source: { image },
  }
}

/** Reads .ytd dictionaries, images and ZIPs of either. Files that fail become warnings. */
export async function collectTextures(files: File[]): Promise<{ items: TextureItem[]; warnings: string[] }> {
  if (files.reduce((sum, f) => sum + f.size, 0) > MAX_UPLOAD_BYTES) throw new Error('Upload exceeds 500 MB limit')
  const warnings: string[] = []
  const items: TextureItem[] = []

  const add = async (name: string, blob: Blob) => {
    try {
      if (/\.ytd$/i.test(name)) items.push(...fromYtd(new Uint8Array(await blob.arrayBuffer()), name.replace(/\.ytd$/i, '')))
      else items.push(await fromImage(blob, name))
    } catch (e) {
      warnings.push(`${name}: ${(e as Error).message}`)
    }
    await breathe()
  }

  for (const file of files) {
    if (/\.zip$/i.test(file.name)) {
      const zip = await JSZip.loadAsync(file)
      for (const [path, entry] of Object.entries(zip.files)) {
        const name = path.split('/').pop()!
        if (entry.dir || /(^|\/)__MACOSX\//.test(path) || !(IMAGE_RE.test(name) || /\.ytd$/i.test(name))) continue
        await add(name, await entry.async('blob'))
      }
    } else if (IMAGE_RE.test(file.name) || /\.ytd$/i.test(file.name)) await add(file.name, file)
    else warnings.push(`${file.name}: unsupported file type`)
  }
  return { items, warnings }
}

/** Nearest power of two, between 4 and `max`: the only sizes the game takes. */
const gameSide = (side: number, max: number) => Math.max(4, Math.min(max, 2 ** Math.round(Math.log2(side))))

function optimizeYtd(t: YtdTexture, max: number): NonNullable<TextureItem['output']> {
  const kept = (texture: YtdTexture, note?: string) => ({ texture, format: texture.formatName, bytes: texture.data.length, note })
  const uncompressed = !/^(DXT|BC)/.test(t.formatName)
  const small = dropMips(t, max)
  const tooBig = Math.max(small.width, small.height) > max
  // Dropping the largest mips loses nothing else; only re-encode when that is not enough.
  if (!tooBig && !(uncompressed && t.formatName in { A8R8G8B8: 1, X8R8G8B8: 1, A8B8G8R8: 1 })) return kept(small)
  if (!canDecodeTexture(small)) return kept(small, `${t.formatName} without mipmaps, kept as it is`)
  const w = gameSide(small.width, max)
  const h = gameSide(small.height, max)
  const texture = encodeRgba(t.name, resize(textureToCanvas(small), w, h))
  if (texture.data.length >= t.data.length) return kept(t)
  return { texture, format: texture.format, bytes: texture.data.length }
}

function encodeRgba(name: string, canvas: HTMLCanvasElement) {
  const { width, height } = canvas
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
  return encodeTexture(name, new Uint8Array(data.buffer), width, height)
}

export function optimizeTexture(item: TextureItem, preset: OptimizePreset): TextureItem {
  const max = item.limit === 'original' ? MAX_SIDE : (item.limit ?? PRESET_SIDE[preset])
  if ('ytd' in item.source) {
    const { ytd } = item.source
    if (item.limit === 'original') return { ...item, output: { texture: ytd, format: ytd.formatName, bytes: ytd.data.length } }
    return { ...item, output: optimizeYtd(ytd, max) }
  }
  const { image } = item.source
  const scale = Math.min(1, max / Math.max(image.width, image.height))
  const texture = encodeRgba(item.name, resize(image, gameSide(image.width * scale, max), gameSide(image.height * scale, max)))
  return { ...item, output: { texture, format: texture.format, bytes: texture.data.length } }
}

export async function optimizeAll(items: TextureItem[], preset: OptimizePreset, onProgress?: (done: number) => void) {
  const out: TextureItem[] = []
  for (const item of items) {
    out.push(optimizeTexture(item, preset))
    onProgress?.(out.length)
    await breathe()
  }
  return out
}

export function totals(items: TextureItem[]) {
  const original = items.reduce((s, i) => s + i.originalBytes, 0)
  const optimized = items.reduce((s, i) => s + (i.output?.bytes ?? i.originalBytes), 0)
  return { original, optimized, saved: Math.max(0, original - optimized), label: `${formatBytes(original)} → ${formatBytes(optimized)}` }
}

/** One .ytd per source dictionary; loose images share `looseName`.ytd. */
export function buildPacks(items: TextureItem[], looseName: string): { name: string; file: Uint8Array; textures: number }[] {
  const packs = new Map<string, TextureDef[]>()
  for (const item of items) {
    const name = item.pack ?? looseName
    const list = packs.get(name) ?? []
    list.push(item.output!.texture)
    packs.set(name, list)
  }
  return [...packs].map(([name, textures]) => {
    // The game looks textures up by name, so a dictionary can't hold the same one twice.
    const seen = new Map(textures.map((t) => [t.name.toLowerCase(), t]))
    return { name, file: buildYtd([...seen.values()]), textures: seen.size }
  })
}

export async function exportOptimizedZip(items: TextureItem[], looseName: string) {
  const zip = new JSZip()
  const pack = slugify(looseName) || 'textures'
  const root = zip.folder('optimized_textures')!
  const packs = buildPacks(items, pack)
  for (const p of packs) root.file(`stream/${p.name}.ytd`, p.file, { compression: 'STORE' })
  root.file('fxmanifest.lua', `fx_version 'cerulean'\ngame 'gta5'\n\nname 'optimized_textures'\ndescription 'Texture dictionaries optimized with LABSEVE7 Map Studio'\n`)
  root.file(
    'README.md',
    `# Optimized textures

${packs.map((p) => `- \`stream/${p.name}.ytd\` (${p.textures} texture${p.textures === 1 ? '' : 's'})`).join('\n')}

Replace the original .ytd of your resource with the file of the same name, or drop this folder
into \`resources/\` and add \`ensure optimized_textures\` to \`server.cfg\`.
`,
  )
  return { blob: await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), packs }
}

