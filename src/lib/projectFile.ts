import JSZip from 'jszip'
import type { MapDocument, MapElement, Project } from '@/types'
import { normalizeDocument } from './elements'
import { readFileAsDataURL } from './utils'

/*
 * Every exported resource carries the studio project in config/project.json. Its images sit
 * next to it in config/images/, so the project opens again on any account or computer.
 */

const IMAGE_DIR = 'images/'
const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' }
const TYPES: Record<string, string> = Object.fromEntries(Object.entries(EXTENSIONS).map(([type, ext]) => [ext, type]))
const ELEMENT_TYPES = new Set<MapElement['type']>(['text', 'image', 'zone', 'line', 'marker'])

/** Rewrites every image address of a document through `map` (called once per distinct address). */
async function mapImages(doc: MapDocument, map: (src: string) => Promise<string>): Promise<MapDocument> {
  const done = new Map<string, Promise<string>>()
  const swap = (src: string) => {
    if (!src) return Promise.resolve(src)
    let next = done.get(src)
    if (!next) {
      next = map(src)
      done.set(src, next)
    }
    return next
  }
  return {
    ...doc,
    baseMap: { ...doc.baseMap, src: await swap(doc.baseMap.src) },
    elements: await Promise.all(doc.elements.map(async (e): Promise<MapElement> => (e.type === 'image' ? { ...e, src: await swap(e.src) } : e))),
  }
}

/** Writes project.json and its images into `folder`. An image that can't be read keeps its address. */
export async function writeProjectFile(folder: JSZip, project: Project) {
  let count = 0
  const document = await mapImages(project.document, async (src) => {
    try {
      const res = await fetch(src)
      if (!res.ok) return src
      const blob = await res.blob()
      const name = `${IMAGE_DIR}${++count}.${EXTENSIONS[blob.type] ?? 'png'}`
      folder.file(name, await blob.arrayBuffer(), { compression: 'STORE' })
      return name
    } catch {
      return src
    }
  })
  const { thumbnail: _thumbnail, ownerId: _ownerId, ...rest } = project
  folder.file('project.json', JSON.stringify({ ...rest, document }, null, 2))
}

export interface ProjectFile {
  name: string
  document: MapDocument
}

function parseProject(json: string): ProjectFile {
  const data = JSON.parse(json) as Partial<Project>
  const doc = data.document
  if (!doc?.baseMap || !Array.isArray(doc.elements) || !doc.world) throw new Error('This file is not a Map Studio project')
  return {
    name: String(data.name || 'Imported project').slice(0, 120),
    document: normalizeDocument({ ...doc, version: 1, elements: doc.elements.filter((e) => ELEMENT_TYPES.has(e?.type)) }),
  }
}

/** Finds an exported project (the resource ZIP or its project.json) among dropped files. */
export async function readProjectFile(files: File[]): Promise<ProjectFile | null> {
  for (const file of files) {
    if (/\.json$/i.test(file.name)) return parseProject(await file.text())
    if (!/\.zip$/i.test(file.name)) continue
    const zip = await JSZip.loadAsync(file)
    const entry = zip.file(/(^|\/)config\/project\.json$/)[0]
    if (!entry) continue
    const project = parseProject(await entry.async('string'))
    const dir = entry.name.slice(0, -'project.json'.length)
    const document = await mapImages(project.document, async (src) => {
      const image = src.startsWith(IMAGE_DIR) ? zip.file(dir + src) : null
      if (!image) return src
      const type = TYPES[src.split('.').pop()!] ?? 'image/png'
      return readFileAsDataURL(new Blob([await image.async('arraybuffer')], { type }))
    })
    return { ...project, document }
  }
  return null
}
