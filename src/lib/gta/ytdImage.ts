import { decodeDds } from '../dds'
import { dropMips, type YtdTexture } from './ytd'

/** Pixel layouts the DDS decoder reads, as [bits per pixel, R, G, B, A masks]. */
const MASKS: Record<string, [number, number, number, number, number]> = {
  A8R8G8B8: [32, 0x00ff0000, 0x0000ff00, 0x000000ff, 0xff000000],
  X8R8G8B8: [32, 0x00ff0000, 0x0000ff00, 0x000000ff, 0],
  A8B8G8R8: [32, 0x000000ff, 0x0000ff00, 0x00ff0000, 0xff000000],
  A1R5G5B5: [16, 0x7c00, 0x03e0, 0x001f, 0x8000],
}

export const canDecodeTexture = (t: YtdTexture) => t.formatName in MASKS || /^DXT[135]$/.test(t.formatName)

/** A texture as a .dds file: what other tools open, and what our own decoder reads. */
export function textureToDds(t: YtdTexture): Uint8Array<ArrayBuffer> {
  const file = new Uint8Array(128 + t.data.length)
  const v = new DataView(file.buffer)
  const set = (at: number, value: number) => v.setUint32(at, value >>> 0, true)
  const masks = MASKS[t.formatName]
  set(0, 0x20534444)
  set(4, 124)
  set(8, 0x1007 | (t.levels > 1 ? 0x20000 : 0) | (masks ? 0x8 : 0x80000))
  set(12, t.height)
  set(16, t.width)
  set(20, masks ? (t.width * masks[0]) / 8 : t.data.length)
  set(28, t.levels)
  set(76, 32)
  if (masks) {
    set(80, 0x40 | (masks[4] ? 0x1 : 0))
    masks.forEach((m, i) => set(88 + i * 4, m))
  } else {
    set(80, 0x4)
    set(84, t.raw.formatCode)
  }
  set(108, 0x1000 | (t.levels > 1 ? 0x400008 : 0))
  file.set(t.data, 128)
  return file
}

/** Decodes a texture (or its first mip within `maxSide`) to RGBA. */
export function decodeTexture(t: YtdTexture, maxSide = Infinity): { rgba: Uint8Array; width: number; height: number } {
  if (!canDecodeTexture(t)) throw new Error(`${t.name}: ${t.formatName} textures have no preview`)
  const level = dropMips(t, maxSide)
  const { data } = decodeDds(textureToDds(level).buffer)
  return { rgba: new Uint8Array(data.buffer), width: level.width, height: level.height }
}

export function textureToCanvas(t: YtdTexture, maxSide = Infinity): HTMLCanvasElement {
  const { rgba, width, height } = decodeTexture(t, maxSide)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer as ArrayBuffer), width, height), 0, 0)
  return canvas
}
