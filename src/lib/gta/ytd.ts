import { inflateSync } from 'fflate'
import { TextureBlock, TextureDictionaryBlock, type TextureDef } from './drawable'
import { buildResource, GRAPHICS_BASE, pageFlags, SYSTEM_BASE } from './resource'

/** Resource version of GTA V (legacy) texture dictionaries. */
export const YTD_VERSION = 13

/** How a D3D format code stores pixels: bytes per 4×4 block, or bytes per pixel. */
interface FormatLayout {
  name: string
  block?: number
  pixel?: number
}

const fourCC = (s: string) => (s.charCodeAt(0) | (s.charCodeAt(1) << 8) | (s.charCodeAt(2) << 16) | (s.charCodeAt(3) << 24)) >>> 0

const FORMATS = new Map<number, FormatLayout>([
  [fourCC('DXT1'), { name: 'DXT1', block: 8 }],
  [fourCC('DXT3'), { name: 'DXT3', block: 16 }],
  [fourCC('DXT5'), { name: 'DXT5', block: 16 }],
  [fourCC('ATI1'), { name: 'BC4', block: 8 }],
  [fourCC('ATI2'), { name: 'BC5', block: 16 }],
  [fourCC('BC7 '), { name: 'BC7', block: 16 }],
  [21, { name: 'A8R8G8B8', pixel: 4 }],
  [22, { name: 'X8R8G8B8', pixel: 4 }],
  [32, { name: 'A8B8G8R8', pixel: 4 }],
  [25, { name: 'A1R5G5B5', pixel: 2 }],
  [28, { name: 'A8', pixel: 1 }],
  [50, { name: 'L8', pixel: 1 }],
])

function levelBytes(f: FormatLayout, width: number, height: number) {
  if (f.block) return Math.max(1, Math.ceil(width / 4)) * Math.max(1, Math.ceil(height / 4)) * f.block
  return Math.max(1, width) * Math.max(1, height) * f.pixel!
}

/** Row stride the way the game's headers carry it (a quarter of a block row when compressed). */
const strideOf = (f: FormatLayout, width: number) => (f.block ? (Math.max(1, Math.ceil(width / 4)) * f.block) / 4 : width * f.pixel!)

export interface YtdTexture extends TextureDef {
  formatName: string
  raw: NonNullable<TextureDef['raw']>
}

/** Writes a .ytd the game can stream (same block layout as CodeWalker and OpenIV read). */
export function buildYtd(textures: TextureDef[]): Uint8Array {
  if (!textures.length) throw new Error('A .ytd needs at least one texture')
  return buildResource(new TextureDictionaryBlock(textures.map((t) => new TextureBlock(t))), YTD_VERSION)
}

/** Reads every texture of a .ytd, pixels untouched. */
export function readYtd(file: Uint8Array): YtdTexture[] {
  const head = new DataView(file.buffer, file.byteOffset, file.byteLength)
  if (file.length < 16 || head.getUint32(0, true) !== 0x37435352) throw new Error('Not a GTA V resource (RSC7 header missing)')
  const version = head.getInt32(4, true)
  if (version === 5) throw new Error('This .ytd is for GTA V Enhanced; export the Legacy version')
  if (version !== YTD_VERSION) throw new Error('This resource is not a texture dictionary (.ytd)')
  const systemSize = pageFlags(head.getUint32(8, true)).size
  const graphicsSize = pageFlags(head.getUint32(12, true)).size
  const data = inflateSync(file.subarray(16), { out: new Uint8Array(systemSize + graphicsSize) })
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength)

  // Pointers are 64-bit, but every address fits in the low half.
  const offset = (at: number) => {
    const p = v.getUint32(at, true)
    if (p >= GRAPHICS_BASE) return systemSize + (p - GRAPHICS_BASE)
    if (p >= SYSTEM_BASE) return p - SYSTEM_BASE
    throw new Error('Damaged .ytd (null pointer)')
  }
  const text = (at: number) => {
    let s = ''
    for (let i = at; i < data.length && data[i]; i++) s += String.fromCharCode(data[i])
    return s
  }

  const count = v.getUint16(0x38, true)
  if (!count) return []
  const list = offset(0x30)
  const out: YtdTexture[] = []
  for (let i = 0; i < count; i++) {
    const t = offset(list + i * 8)
    const width = v.getUint16(t + 0x50, true)
    const height = v.getUint16(t + 0x52, true)
    const formatCode = v.getUint32(t + 0x58, true)
    const levels = Math.max(1, v.getUint8(t + 0x5d))
    const name = text(offset(t + 0x28))
    const layout = FORMATS.get(formatCode)
    if (!layout) throw new Error(`${name}: unknown texture format ${formatCode}`)
    let size = 0
    for (let l = 0; l < levels; l++) size += levelBytes(layout, width >> l, height >> l)
    const start = offset(t + 0x70)
    if (start + size > data.length) throw new Error(`${name}: damaged .ytd (pixels missing)`)
    out.push({
      name,
      width,
      height,
      levels,
      format: layout.name === 'DXT1' ? 'DXT1' : layout.name === 'A8R8G8B8' ? 'A8R8G8B8' : 'DXT5',
      formatName: layout.name,
      data: data.slice(start, start + size),
      raw: { formatCode, stride: v.getUint16(t + 0x56, true), usage: v.getUint32(t + 0x40, true) },
    })
  }
  return out
}

/** Drops the largest mip levels until the texture fits `maxSide`: smaller without recompressing. */
export function dropMips(t: YtdTexture, maxSide: number): YtdTexture {
  const layout = FORMATS.get(t.raw.formatCode)!
  let { width, height, levels } = t
  let skip = 0
  while (levels > 1 && Math.max(width, height) > maxSide && Math.min(width, height) > 4) {
    skip += levelBytes(layout, width, height)
    width >>= 1
    height >>= 1
    levels--
  }
  if (!skip) return t
  return { ...t, width, height, levels, data: t.data.subarray(skip), raw: { ...t.raw, stride: strideOf(layout, width) } }
}
