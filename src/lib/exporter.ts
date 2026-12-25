import JSZip from 'jszip'
import type { MapDocument, MapElement, Project } from '@/types'
import { absolutePoints, canvasToWorld, polygonCentroid } from './geometry'
import { canvasToBlob, renderDocument } from './render'
import { CAYO_PERICO, isInCayo } from './cayo'
import { mapFrame, type PixelRect } from './mapFrame'
import { OVERLAY_FX, overlayFxOf } from './overlayFx'
import { nuiIndexHtml, nuiOverlayJs, nuiScriptJs, nuiStyleCss } from './overlayNui'
import { encodeTexture } from './gta/dxt'
import { buildYtd } from './gta/ytd'
import { writeProjectFile } from './projectFile'
import { hexToRgb, round, slugify } from './utils'

export interface ExportOptions {
  resourceName: string
  includeTextures: boolean
  splitTiles: boolean
  includeHtml: boolean
  /** Pack the tiles into minimap_sea_R_C.ytd files the game streams as they are. */
  ytdTiles: boolean
  tileColumns: number
  tileRows: number
  onProgress?: (pct: number, label: string) => void
}

/** Which island a position belongs to; only set when the project includes Cayo Perico. */
type Region = 'los_santos' | 'cayo_perico'

interface ZoneOut {
  id: string
  region?: Region
  name: string
  type: string
  description: string
  color: string
  alpha: number
  border: { color: string; width: number }
  polygon: { x: number; y: number }[]
  center: { x: number; y: number }
  size: { width: number; height: number }
  blipColour: number
}

interface MarkerOut {
  id: string
  region?: Region
  name: string
  icon: string
  label: string
  color: string
  blipSprite: number
  blipColour: number
  scale: number
  position: { x: number; y: number; z: number }
}

interface LabelOut {
  id: string
  region?: Region
  text: string
  font: string
  size: number
  color: string
  rotation: number
  position: { x: number; y: number }
}

const BLIP_COLOURS: [number, string][] = [
  [0, '#ffffff'],
  [1, '#e03232'],
  [2, '#71cb71'],
  [3, '#5db6e5'],
  [5, '#eec64e'],
  [8, '#f28cc1'],
  [17, '#f0a83f'],
  [27, '#a35bd7'],
  [40, '#8c8c8c'],
  [47, '#ff8a1f'],
  [29, '#2b62d6'],
  [69, '#3fb35f'],
]

export function nearestBlipColour(hex: string) {
  const [r, g, b] = hexToRgb(hex)
  let best = 0
  let bestD = Infinity
  for (const [idx, c] of BLIP_COLOURS) {
    const [r2, g2, b2] = hexToRgb(c)
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2
    if (d < bestD) {
      bestD = d
      best = idx
    }
  }
  return best
}

/** World position an element is anchored at (its centre for shapes and images). */
function elementAnchor(el: MapElement, doc: MapDocument) {
  if (el.type === 'zone' || el.type === 'line') {
    const c = polygonCentroid(absolutePoints(el))
    return canvasToWorld(c.x, c.y, doc)
  }
  if (el.type === 'image') return canvasToWorld(el.x + el.width / 2, el.y + el.height / 2, doc)
  return canvasToWorld(el.x, el.y, doc)
}

/** True for elements designed on Cayo Perico (only when the project includes the island). */
const isCayoElement = (el: MapElement, doc: MapDocument) => {
  if (!doc.cayoPerico) return false
  const w = elementAnchor(el, doc)
  return isInCayo(w.x, w.y)
}

export function buildPositions(doc: MapDocument) {
  // Same test the tile export uses, so an element is never tagged one island and drawn on the other.
  const regionOf = (el: MapElement): Region | undefined => (doc.cayoPerico ? (isCayoElement(el, doc) ? 'cayo_perico' : 'los_santos') : undefined)
  const zones: ZoneOut[] = []
  const markers: MarkerOut[] = []
  const labels: LabelOut[] = []
  const lines: { id: string; name: string; color: string; width: number; points: { x: number; y: number }[] }[] = []

  for (const el of doc.elements) {
    if (!el.visible) continue
    switch (el.type) {
      case 'zone': {
        const pts = absolutePoints(el).map((p) => canvasToWorld(p.x, p.y, doc))
        const xs = pts.map((p) => p.x)
        const ys = pts.map((p) => p.y)
        const minX = Math.min(...xs)
        const maxX = Math.max(...xs)
        const minY = Math.min(...ys)
        const maxY = Math.max(...ys)
        zones.push({
          id: el.id,
          region: regionOf(el),
          name: el.name,
          type: el.zoneType,
          description: el.description,
          color: el.fill,
          alpha: round(el.fillOpacity, 2),
          border: { color: el.stroke, width: el.strokeWidth },
          polygon: pts,
          center: { x: round((minX + maxX) / 2), y: round((minY + maxY) / 2) },
          size: { width: round(maxX - minX), height: round(maxY - minY) },
          blipColour: nearestBlipColour(el.fill),
        })
        break
      }
      case 'marker': {
        const w = canvasToWorld(el.x, el.y, doc)
        markers.push({
          id: el.id,
          region: regionOf(el),
          name: el.name,
          icon: el.icon,
          label: el.label,
          color: el.color,
          blipSprite: el.blipSprite,
          blipColour: nearestBlipColour(el.color),
          scale: round(el.size / 40, 2),
          position: { x: w.x, y: w.y, z: 30.0 },
        })
        break
      }
      case 'text': {
        const w = canvasToWorld(el.x, el.y, doc)
        labels.push({
          id: el.id,
          region: regionOf(el),
          text: el.text,
          font: el.fontFamily,
          size: el.fontSize,
          color: el.fill,
          rotation: el.rotation,
          position: w,
        })
        break
      }
      case 'line': {
        lines.push({
          id: el.id,
          name: el.name,
          color: el.stroke,
          width: el.strokeWidth,
          points: absolutePoints(el).map((p) => canvasToWorld(p.x, p.y, doc)),
        })
        break
      }
      default:
        break
    }
  }
  return { zones, markers, labels, lines }
}

const luaStr = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ')}"`

function fxmanifest(name: string, opts: ExportOptions) {
  return `fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name '${name}'
description 'Custom minimap generated with LABSEVE7 Map Studio'
author 'LABSEVE7 Map Studio'
version '1.0.0'

shared_script 'config/config.lua'
client_script 'client.lua'
server_script 'server.lua'
${
  opts.includeHtml
    ? `
ui_page 'html/index.html'

files {
    'html/index.html',
    'html/style.css',
    'html/overlay.js',
    'html/script.js',
    'config/positions.json'
}
`
    : `
files {
    'config/positions.json'
}
`
}${
  opts.includeTextures
    ? opts.splitTiles && opts.ytdTiles
      ? `
-- The minimap_sea_R_C.ytd files in stream/ replace the vanilla map tiles automatically.
`
      : `
-- Pack the PNGs in textures/ into .ytd files inside stream/ (see textures/README.txt).
`
    : ''
}`
}

function configLua(doc: MapDocument, data: ReturnType<typeof buildPositions>, opts: ExportOptions) {
  const fx = overlayFxOf(doc)
  const zones = data.zones
    .map(
      (z) => `    {
        id = ${luaStr(z.id)},${z.region ? `\n        region = ${luaStr(z.region)},` : ''}
        name = ${luaStr(z.name)},
        type = ${luaStr(z.type)},
        description = ${luaStr(z.description)},
        color = ${luaStr(z.color)},
        blipColour = ${z.blipColour},
        alpha = ${Math.round(z.alpha * 255)},
        center = vector2(${z.center.x}, ${z.center.y}),
        size = vector2(${z.size.width}, ${z.size.height}),
        polygon = {
${z.polygon.map((p) => `            vector2(${p.x}, ${p.y})`).join(',\n')}
        }
    }`,
    )
    .join(',\n')

  const markers = data.markers
    .map(
      (m) => `    {
        id = ${luaStr(m.id)},${m.region ? `\n        region = ${luaStr(m.region)},` : ''}
        label = ${luaStr(m.label || m.name)},
        icon = ${luaStr(m.icon)},
        sprite = ${m.blipSprite},
        colour = ${m.blipColour},
        scale = ${m.scale},
        coords = vector3(${m.position.x}, ${m.position.y}, ${m.position.z})
    }`,
    )
    .join(',\n')

  const labels = data.labels
    .map(
      (l) =>
        `    { text = ${luaStr(l.text)}, coords = vector2(${l.position.x}, ${l.position.y}), size = ${l.size}, color = ${luaStr(l.color)}${l.region ? `, region = ${luaStr(l.region)}` : ''} }`,
    )
    .join(',\n')

  return `Config = {}

-- World bounds used to convert the minimap texture into GTA coordinates.
Config.World = {
    minX = ${doc.world.minX}, maxX = ${doc.world.maxX},
    minY = ${doc.world.minY}, maxY = ${doc.world.maxY}
}

-- Show area blips for zones on the radar / pause map.
Config.ShowZoneBlips = true
-- Show markers as blips.
Config.ShowMarkerBlips = true
-- Draw zone names as 3D text when the player is nearby.
Config.DrawZoneNames = false
${
  opts.includeHtml
    ? `
-- Animated effects drawn by html/ (NUI) over the in-game maps. The overlay follows them
-- on any resolution, safe zone and aspect ratio, and hides with a hidden HUD or radar.
-- Players toggle it with /${OVERLAY_COMMAND} (remembered).
Config.Overlay = {
    Enabled = true,
    Command = ${luaStr(OVERLAY_COMMAND)},
    -- Where the effects play: the minimap, the expanded radar (bigmap) and the
    -- full-screen blip map of the pause menu.
    Radar = ${fx.targets?.radar !== false},
    Bigmap = ${fx.targets?.bigmap !== false},
    PauseMap = ${fx.targets?.pause !== false},
    -- ${OVERLAY_FX.map((f) => f.id).join(', ')}
    Effects = { ${fx.ids.map(luaStr).join(', ')} },
    Intensity = ${fx.intensity.toFixed(2)}, -- 0.0 - 1.0
    Speed = ${fx.speed.toFixed(2)}, -- 0.25 - 3.0
    Color = ${luaStr(fx.color)},
    Color2 = ${luaStr(fx.color2 ?? fx.color)}, -- second accent: comet, plasma
    -- Strength of single effects on top of Intensity (0.0 - 1.5, 1.0 when missing).
    Amounts = { ${Object.entries(fx.amounts ?? {})
      .map(([id, v]) => `${id} = ${v.toFixed(2)}`)
      .join(', ')} },
    FPS = 30, -- 10 - 60: animation rate of the overlay
    -- Nudge the radar overlays if another resource moves or resizes the radar (fractions of the screen).
    Adjust = { x = 0.0, y = 0.0, width = 0.0, height = 0.0 }
}
`
    : ''
}${
  doc.cayoPerico
    ? `
-- Cayo Perico island. Needs sv_enforceGameBuild ${CAYO_PERICO.minGameBuild} or newer in server.cfg.
-- Within LoadDistance of Center the island is streamed and the radar / pause map
-- switch to the island map, like GTA Online does.
Config.CayoPerico = {
    Enabled = true,
    Center = vector3(${CAYO_PERICO.center.x}, ${CAYO_PERICO.center.y}, ${CAYO_PERICO.center.z.toFixed(1)}),
    LoadDistance = ${CAYO_PERICO.loadDistance.toFixed(1)}
}
`
    : ''
}
Config.Zones = {
${zones}
}

Config.Markers = {
${markers}
}

Config.Labels = {
${labels}
}
`
}

function clientLua(opts: ExportOptions, doc: MapDocument) {
  return `-- Generated by LABSEVE7 Map Studio
local zoneBlips, markerBlips = {}, {}

local function createZoneBlips()
    if not Config.ShowZoneBlips then return end
    for _, zone in ipairs(Config.Zones) do
        local blip = AddBlipForArea(zone.center.x, zone.center.y, 30.0, zone.size.x, zone.size.y)
        SetBlipRotation(blip, 0)
        SetBlipColour(blip, zone.blipColour)
        SetBlipAlpha(blip, zone.alpha)
        BeginTextCommandSetBlipName("STRING")
        AddTextComponentSubstringPlayerName(zone.name)
        EndTextCommandSetBlipName(blip)
        zoneBlips[#zoneBlips + 1] = blip
    end
end

local function createMarkerBlips()
    if not Config.ShowMarkerBlips then return end
    for _, m in ipairs(Config.Markers) do
        local blip = AddBlipForCoord(m.coords.x, m.coords.y, m.coords.z)
        SetBlipSprite(blip, m.sprite)
        SetBlipDisplay(blip, 4)
        SetBlipScale(blip, m.scale)
        SetBlipColour(blip, m.colour)
        SetBlipAsShortRange(blip, true)
        BeginTextCommandSetBlipName("STRING")
        AddTextComponentSubstringPlayerName(m.label)
        EndTextCommandSetBlipName(blip)
        markerBlips[#markerBlips + 1] = blip
    end
end

-- The radar keeps its vanilla size and position: the minimap_sea_R_C.ytd files in
-- stream/ replace its textures one to one.
CreateThread(function()
    createZoneBlips()
    createMarkerBlips()
end)
${
  doc.cayoPerico
    ? `
-- Cayo Perico: streams the island and switches the radar / pause map to the island
-- map while the player is near it (Config.CayoPerico).
CreateThread(function()
    local cayo = Config.CayoPerico
    if not cayo or not cayo.Enabled then return end
    if GetGameBuildNumber() < ${CAYO_PERICO.minGameBuild} then
        print(("[%s] Cayo Perico needs sv_enforceGameBuild ${CAYO_PERICO.minGameBuild} or newer in server.cfg"):format(GetCurrentResourceName()))
        return
    end
    local loaded = nil
    while true do
        local near = #(GetEntityCoords(PlayerPedId()) - cayo.Center) < cayo.LoadDistance
        if near ~= loaded then
            loaded = near
            Citizen.InvokeNative(0x9A9D1BA639675CF1, "HeistIsland", near) -- SET_ISLAND_ENABLED: island map data
            Citizen.InvokeNative(0x5E1460624D194A38, near) -- SET_USE_ISLAND_MAP: radar and pause map
        end
        Wait(2000)
    end
end)
`
    : ''
}
CreateThread(function()
    while true do
        Wait(0)
        if Config.DrawZoneNames then
            local ped = PlayerPedId()
            local pos = GetEntityCoords(ped)
            for _, zone in ipairs(Config.Zones) do
                local dist = #(vector2(pos.x, pos.y) - zone.center)
                if dist < 120.0 then
                    local onScreen, sx, sy = World3dToScreen2d(zone.center.x, zone.center.y, pos.z + 10.0)
                    if onScreen then
                        SetTextScale(0.35, 0.35)
                        SetTextFont(4)
                        SetTextCentre(true)
                        SetTextOutline()
                        BeginTextCommandDisplayText("STRING")
                        AddTextComponentSubstringPlayerName(zone.name)
                        EndTextCommandDisplayText(sx, sy)
                    end
                end
            end
        else
            Wait(500)
        end
    end
end)
${opts.includeHtml ? overlayLua : ''}
-- Exports for other resources
exports("GetZones", function() return Config.Zones end)
exports("GetMarkers", function() return Config.Markers end)
-- Even-odd ray cast so polygon and rotated zones match their real shape.
local function pointInPolygon(x, y, poly)
    local inside, j = false, #poly
    for i = 1, #poly do
        local a, b = poly[i], poly[j]
        if (a.y > y) ~= (b.y > y) and x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x then
            inside = not inside
        end
        j = i
    end
    return inside
end

exports("GetZoneAt", function(x, y)
    for _, zone in ipairs(Config.Zones) do
        local hx, hy = zone.size.x / 2, zone.size.y / 2
        if x >= zone.center.x - hx and x <= zone.center.x + hx and y >= zone.center.y - hy and y <= zone.center.y + hy then
            if not zone.polygon or #zone.polygon < 3 or pointInPolygon(x, y, zone.polygon) then
                return zone
            end
        end
    end
    return nil
end)
`
}

const serverLua = `-- Generated by LABSEVE7 Map Studio
-- Zones and markers for your server scripts: exports["<resource>"]:GetZones()
exports("GetZones", function() return Config.Zones end)
exports("GetMarkers", function() return Config.Markers end)

-- Clients can also ask for the zones (e.g. after your script changes who owns them).
RegisterNetEvent("fms:requestZones", function()
    TriggerClientEvent("fms:receiveZones", source, Config.Zones)
end)
`

const OVERLAY_COMMAND = 'minimapoverlay'

/** Keeps the NUI effects canvas over the radar (see overlayNui.ts for the page side). */
const overlayLua = `
-- Animated overlay (html/): the NUI page paints Config.Overlay.Effects over the radar,
-- the expanded radar and the pause menu map.
local overlay = { ready = false, enabled = false }

-- Where each map is on screen (0-1). Radar size measured by glitchdetector
-- (fivem-minimap-anchor), expanded radar by Boost-DynamicHud: both sit in the bottom-left
-- corner of the safe zone, inside a centred 16:9 area on wider screens. The pause map
-- fills the screen. \`unit\` (0-1 of the screen height) keeps lines radar-sized.
local function surfaceLayout(surface)
    local resX, resY = GetActiveScreenResolution()
    local margin = (1.0 - GetSafeZoneSize()) * 0.5
    local unit = 1.0 / 5.674 / 100.0
    local x, y, w, h
    if surface == "pause" then
        local ix = math.max(resX * margin, resY * 0.015)
        local iy = math.max(resY * margin, resY * 0.015)
        x, y, w, h = ix, iy, resX - ix * 2.0, resY - iy * 2.0
        unit = unit * 1.6
    else
        if surface == "bigmap" then
            w, h = resY / 2.52, resY / 2.3374
            unit = unit * 1.6
        else
            w, h = resY / 4.0, resY / 5.674
        end
        local hudW = math.min(resX, resY * 16.0 / 9.0)
        x = (resX - hudW) / 2.0 + hudW * margin
        y = resY * (1.0 - margin) - h
    end
    local adjust = surface ~= "pause" and Config.Overlay.Adjust or {}
    return {
        x = x / resX + (adjust.x or 0.0),
        y = y / resY + (adjust.y or 0.0),
        w = w / resX + (adjust.width or 0.0),
        h = h / resY + (adjust.height or 0.0)
    }, unit
end

-- Depending on the native and the game build, booleans arrive as true / false or 1 / 0.
local function truthy(value)
    return value ~= nil and value ~= false and value ~= 0
end

local function isOn(native)
    return native ~= nil and truthy(native())
end

-- The map is the first tab of the pause menu. Where the game reports the map page's
-- context, the effects hide on the other tabs; otherwise they stay while it is open.
local mapContext, mapContextSeen = GetHashKey("MAP_CanZoom"), false
local function onPauseMap()
    if PauseMenuIsContextActive == nil then return true end
    if truthy(PauseMenuIsContextActive(mapContext)) then
        mapContextSeen = true
        return true
    end
    return not mapContextSeen
end

-- Which map is on screen right now, or nil when the effects should not show.
local function currentSurface()
    if not overlay.enabled then return nil end
    if isOn(IsPauseMenuActive) then
        return Config.Overlay.PauseMap and onPauseMap() and "pause" or nil
    end
    if isOn(IsRadarHidden) or isOn(IsHudHidden) or isOn(IsPlayerSwitchInProgress) or isOn(IsScreenFadedOut) then
        return nil
    end
    if isOn(IsBigmapActive) then
        return Config.Overlay.Bigmap and "bigmap" or nil
    end
    return Config.Overlay.Radar and "radar" or nil
end

local function sendOverlayConfig()
    SendNUIMessage({
        action = "fx:config",
        fx = {
            ids = Config.Overlay.Effects,
            intensity = Config.Overlay.Intensity,
            speed = Config.Overlay.Speed,
            color = Config.Overlay.Color,
            color2 = Config.Overlay.Color2,
            amounts = Config.Overlay.Amounts
        },
        fps = Config.Overlay.FPS
    })
end

local lastLayout, lastSend = nil, 0

RegisterNUICallback("fxReady", function(_, cb)
    overlay.ready = true
    lastLayout = nil
    sendOverlayConfig()
    cb("ok")
end)

RegisterCommand(Config.Overlay.Command, function()
    overlay.enabled = not overlay.enabled
    SetResourceKvp("overlay", overlay.enabled and "on" or "off")
end, false)

CreateThread(function()
    overlay.enabled = Config.Overlay.Enabled and GetResourceKvpString("overlay") ~= "off"
    TriggerEvent("chat:addSuggestion", "/" .. Config.Overlay.Command, "Toggle the animated minimap overlay")
    while true do
        local surface = currentSurface()
        local rect, unit = nil, nil
        if surface then rect, unit = surfaceLayout(surface) end
        local key = rect and string.format("%s %.4f %.4f %.4f %.4f", surface, rect.x, rect.y, rect.w, rect.h) or "hidden"
        -- Until the page has answered, keep re-sending: messages sent before it loads are lost.
        if key ~= lastLayout or (not overlay.ready and GetGameTimer() - lastSend > 2000) then
            if not overlay.ready then sendOverlayConfig() end
            SendNUIMessage({ action = "fx:layout", visible = surface ~= nil, surface = surface, rect = rect, unit = unit })
            lastLayout, lastSend = key, GetGameTimer()
        end
        Wait(150)
    end
end)
`

const texturesReadme = (cols: number, rows: number, cayo: boolean, ytd: boolean) => `MINIMAP TEXTURES
================

  minimap_full.png             full composited minimap (reference / NUI use)
  minimap_sea_R_C.png          ${cols} columns x ${rows} rows (R = row, C = column), same naming as the vanilla textures
${
  ytd
    ? `
Nothing to do: stream/ already holds each tile as minimap_sea_R_C.ytd, ready for the game.
These PNGs are only for reference or for touching a tile up by hand. After editing one, open
its .ytd with OpenIV or CodeWalker and replace the texture of the same name.
`
    : `
The game loads each minimap tile from its own texture dictionary, so every PNG
becomes one .ytd with the same name (minimap_sea_0_0.png -> minimap_sea_0_0.ytd).

Steps:
  1. Open OpenIV (or CodeWalker) and, for each minimap_sea_R_C.png, create a texture
     dictionary named minimap_sea_R_C.ytd
  2. Import the matching PNG into it, keeping the file name as the texture name
     (minimap_sea_R_C) - DXT5 / BC3 keeps the transparent sea
  3. Save the ${cols * rows} .ytd files inside the resource's stream/ folder
  4. Restart the resource
`
}
The tiles have the vanilla layout, so the radar keeps its normal size and position.
${
  cayo
    ? `
CAYO PERICO
  cayo_perico.png              your design over the island (reference / NUI use)

Cayo Perico lies outside the vanilla minimap_sea grid: the game draws it with its own
island map, which client.lua switches on near the island. The minimap_sea tiles
therefore only contain Los Santos; zones and markers on the island still become blips.
`
    : ''
}`

const readme = (name: string, project: Project, overlay: boolean, ytd: boolean) => `# ${name}

Generated with **LABSEVE7 Map Studio** from project "${project.name}".

## Install
1. Drop the \`${name}\` folder into your server's \`resources/\` directory
2. Add \`ensure ${name}\` to \`server.cfg\`
${ytd ? '3. Restart the server and clear the client cache if an older minimap still shows' : '3. Convert each \`textures/minimap_sea_R_C.png\` into its own \`stream/minimap_sea_R_C.ytd\` – see \`textures/README.txt\`'}
${
  project.document.cayoPerico
    ? `4. Cayo Perico ships with game build ${CAYO_PERICO.minGameBuild}: add \`sv_enforceGameBuild ${CAYO_PERICO.minGameBuild}\` (or newer) to \`server.cfg\`

## Cayo Perico
Near the island (\`Config.CayoPerico\` in \`config/config.lua\`) the resource streams it and
switches the radar / pause map to the island map. Zones, markers and labels you placed on it
are exported with real GTA coordinates and tagged \`region = "cayo_perico"\`.
`
    : ''
}
## Contents
- \`fxmanifest.lua\` – resource manifest
- \`client.lua\` – creates zone/marker blips${overlay ? ' and keeps the animated overlay on the in-game maps' : ''}
- \`config/config.lua\` – all zones, markers and labels in GTA world coordinates
- \`config/*.json\` – the same data as JSON for other tools
- \`config/project.json\` – full studio project with its images (drop the ZIP on the Import page of LABSEVE7 Map Studio to keep editing)
${ytd ? '- \`stream/\` – the minimap tiles as .ytd, streamed by the game\n' : ''}- \`textures/\` – the same map as PNG
${overlay ? `- \`html/\` – animated effects on the minimap, the expanded radar and the pause map (\`Config.Overlay\`, toggle with /${OVERLAY_COMMAND})\n` : ''}
`

const nextPowerOfTwo = (n: number) => 2 ** Math.ceil(Math.log2(n))

/** Game-ready size of a tile: powers of two, as every GTA texture; 2048 keeps the file streamable. */
const ytdSide = (pixels: number) => Math.min(2048, Math.max(256, nextPowerOfTwo(pixels * 0.9)))

/** One map tile, resampled to `w × h` when given. */
function cutTile(grid: HTMLCanvasElement, cols: number, rows: number, c: number, r: number, w?: number, h?: number) {
  const x0 = Math.round((c * grid.width) / cols)
  const y0 = Math.round((r * grid.height) / rows)
  const sw = Math.round(((c + 1) * grid.width) / cols) - x0
  const sh = Math.round(((r + 1) * grid.height) / rows) - y0
  const out = document.createElement('canvas')
  out.width = w ?? sw
  out.height = h ?? sh
  const ctx = out.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(grid, x0, y0, sw, sh, 0, 0, out.width, out.height)
  return out
}

/** Lets the browser paint the progress bar between heavy steps. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve))

/** Copies a rectangle (document pixels, clamped to the canvas) into a new canvas. */
function crop(source: HTMLCanvasElement, r: PixelRect) {
  const x = Math.max(0, Math.floor(r.x))
  const y = Math.max(0, Math.floor(r.y))
  const w = Math.max(1, Math.min(source.width, Math.ceil(r.x + r.width)) - x)
  const h = Math.max(1, Math.min(source.height, Math.ceil(r.y + r.height)) - y)
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  out.getContext('2d')!.drawImage(source, x, y, w, h, 0, 0, w, h)
  return out
}

export async function exportFiveMResource(project: Project, opts: ExportOptions): Promise<Blob> {
  const doc = project.document
  const progress = (p: number, l: string) => opts.onProgress?.(p, l)
  const name = slugify(opts.resourceName || `${project.name}_minimap`)
  const zip = new JSZip()
  const root = zip.folder(name)!

  progress(5, 'Collecting positions')
  const data = buildPositions(doc)
  const frame = mapFrame(doc)

  root.file('fxmanifest.lua', fxmanifest(name, opts))
  root.file('client.lua', clientLua(opts, doc))
  root.file('server.lua', serverLua)
  root.file('README.md', readme(name, project, opts.includeHtml, opts.includeTextures && opts.splitTiles && opts.ytdTiles))

  const config = root.folder('config')!
  config.file('config.lua', configLua(doc, data, opts))
  config.file('zones.json', JSON.stringify(data.zones, null, 2))
  config.file('markers.json', JSON.stringify(data.markers, null, 2))
  config.file('labels.json', JSON.stringify(data.labels, null, 2))
  config.file(
    'positions.json',
    JSON.stringify(
      {
        generator: 'LABSEVE7 Map Studio',
        project: project.name,
        exportedAt: new Date().toISOString(),
        world: doc.world,
        texture: { width: doc.baseMap.width, height: doc.baseMap.height },
        ...(frame.cayo
          ? {
              canvas: { width: frame.width, height: frame.height, world: frame.world },
              cayoPerico: {
                center: CAYO_PERICO.center,
                loadDistance: CAYO_PERICO.loadDistance,
                minGameBuild: CAYO_PERICO.minGameBuild,
                bounds: CAYO_PERICO.bounds,
              },
            }
          : {}),
        ...data,
      },
      null,
      2,
    ),
  )
  await writeProjectFile(config, project)

  if (opts.includeTextures) {
    progress(20, 'Rendering minimap texture')
    const full = await renderDocument(doc)
    const textures = root.folder('textures')!
    textures.file('minimap_full.png', await canvasToBlob(full, 'image/png'))
    textures.file('README.txt', texturesReadme(opts.tileColumns, opts.tileRows, !!frame.cayo, opts.splitTiles && opts.ytdTiles))

    // The minimap_sea grid only covers Los Santos (the game shows Cayo Perico with its own
    // island map), so the tiles come from a render without the island and its elements.
    let grid = full
    if (frame.cayo) {
      textures.file('cayo_perico.png', await canvasToBlob(crop(full, frame.cayo), 'image/png'))
      progress(30, 'Rendering Los Santos tiles')
      grid = await renderDocument({ ...doc, cayoPerico: false, elements: doc.elements.filter((e) => !isCayoElement(e, doc)) })
    }

    if (opts.splitTiles) {
      const cols = Math.max(1, opts.tileColumns)
      const rows = Math.max(1, opts.tileRows)
      const stream = opts.ytdTiles ? root.folder('stream')! : null
      let i = 0
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          // Vanilla naming is minimap_sea_<row>_<col> (2 columns × 3 rows in the base game).
          const tile = `minimap_sea_${r}_${c}`
          textures.file(`${tile}.png`, await canvasToBlob(cutTile(grid, cols, rows, c, r), 'image/png'))
          if (stream) {
            progress(30 + Math.round((i / (cols * rows)) * 45), `Packing ${tile}.ytd`)
            await breathe()
            const w = ytdSide(grid.width / cols)
            const h = ytdSide(grid.height / rows)
            const pixels = cutTile(grid, cols, rows, c, r, w, h).getContext('2d')!.getImageData(0, 0, w, h).data
            stream.file(`${tile}.ytd`, buildYtd([encodeTexture(tile, new Uint8Array(pixels.buffer), w, h)]), { compression: 'STORE' })
          }
          i++
          progress(30 + Math.round((i / (cols * rows)) * 45), `Tile ${i}/${cols * rows}`)
        }
      }
    }
  }

  if (opts.includeHtml) {
    progress(80, 'Writing radar overlay')
    const html = root.folder('html')!
    html.file('index.html', nuiIndexHtml)
    html.file('style.css', nuiStyleCss)
    html.file('overlay.js', nuiOverlayJs)
    html.file('script.js', nuiScriptJs)
  }

  progress(90, 'Compressing ZIP')
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })
  progress(100, 'Done')
  return blob
}
