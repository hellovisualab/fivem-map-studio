/** GTA V CHandlingData fields we expose in the editor. */
export interface HandlingData {
  handlingName: string
  fMass: number
  fInitialDragCoeff: number
  fPercentSubmerged: number
  fCentreOfMassOffsetX: number
  fCentreOfMassOffsetY: number
  fCentreOfMassOffsetZ: number
  fInertiaMultiplierX: number
  fInertiaMultiplierY: number
  fInertiaMultiplierZ: number
  fDriveBiasFront: number
  nInitialDriveGears: number
  fInitialDriveForce: number
  fDriveInertia: number
  fClutchChangeRateScaleUpShift: number
  fClutchChangeRateScaleDownShift: number
  fInitialDriveMaxFlatVel: number
  fBrakeForce: number
  fBrakeBiasFront: number
  fHandBrakeForce: number
  fSteeringLock: number
  fTractionCurveMax: number
  fTractionCurveMin: number
  fTractionCurveLateral: number
  fTractionSpringDeltaMax: number
  fLowSpeedTractionLossMult: number
  fCamberStiffnesss: number
  fTractionBiasFront: number
  fTractionLossMult: number
  fSuspensionForce: number
  fSuspensionCompDamp: number
  fSuspensionReboundDamp: number
  fSuspensionUpperLimit: number
  fSuspensionLowerLimit: number
  fSuspensionRaise: number
  fSuspensionBiasFront: number
  fAntiRollBarForce: number
  fAntiRollBarBiasFront: number
  fRollCentreHeightFront: number
  fRollCentreHeightRear: number
  fCollisionDamageMult: number
  fWeaponDamageMult: number
  fDeformationDamageMult: number
  fEngineDamageMult: number
  fPetrolTankVolume: number
  fOilVolume: number
  fSeatOffsetDistX: number
  fSeatOffsetDistY: number
  fSeatOffsetDistZ: number
  nMonetaryValue: number
  strModelFlags: string
  strHandlingFlags: string
  strDamageFlags: string
  AIHandling: string
}

export type Drivetrain = 'fwd' | 'awd' | 'rwd'
export type HandlingStyle = 'supercar' | 'sports' | 'drift' | 'offroad' | 'muscle' | 'lowrider' | 'track' | 'rally'

export const DEFAULT_HANDLING: HandlingData = {
  handlingName: 'adder',
  fMass: 1800,
  fInitialDragCoeff: 8.0,
  fPercentSubmerged: 85,
  fCentreOfMassOffsetX: 0,
  fCentreOfMassOffsetY: 0,
  fCentreOfMassOffsetZ: 0,
  fInertiaMultiplierX: 1,
  fInertiaMultiplierY: 1.2,
  fInertiaMultiplierZ: 1.4,
  fDriveBiasFront: 0.5,
  nInitialDriveGears: 6,
  fInitialDriveForce: 0.32,
  fDriveInertia: 1,
  fClutchChangeRateScaleUpShift: 2.2,
  fClutchChangeRateScaleDownShift: 2.2,
  fInitialDriveMaxFlatVel: 160,
  fBrakeForce: 1.0,
  fBrakeBiasFront: 0.52,
  fHandBrakeForce: 0.7,
  fSteeringLock: 40,
  fTractionCurveMax: 2.5,
  fTractionCurveMin: 2.2,
  fTractionCurveLateral: 22.5,
  fTractionSpringDeltaMax: 0.15,
  fLowSpeedTractionLossMult: 1.0,
  fCamberStiffnesss: 0,
  fTractionBiasFront: 0.48,
  fTractionLossMult: 1.0,
  fSuspensionForce: 2.2,
  fSuspensionCompDamp: 1.4,
  fSuspensionReboundDamp: 2.2,
  fSuspensionUpperLimit: 0.1,
  fSuspensionLowerLimit: -0.12,
  fSuspensionRaise: 0,
  fSuspensionBiasFront: 0.5,
  fAntiRollBarForce: 0.8,
  fAntiRollBarBiasFront: 0.5,
  fRollCentreHeightFront: 0.3,
  fRollCentreHeightRear: 0.3,
  fCollisionDamageMult: 1,
  fWeaponDamageMult: 1,
  fDeformationDamageMult: 0.8,
  fEngineDamageMult: 1.5,
  fPetrolTankVolume: 65,
  fOilVolume: 5,
  fSeatOffsetDistX: 0,
  fSeatOffsetDistY: -0.1,
  fSeatOffsetDistZ: 0,
  nMonetaryValue: 80000,
  strModelFlags: '440010',
  strHandlingFlags: '0',
  strDamageFlags: '0',
  AIHandling: 'AVERAGE',
}

export function drivetrainOf(h: HandlingData): Drivetrain {
  if (h.fDriveBiasFront >= 0.9) return 'fwd'
  if (h.fDriveBiasFront <= 0.1) return 'rwd'
  return 'awd'
}


const STYLE_PATCH: Record<HandlingStyle, Partial<HandlingData>> = {
  supercar: {
    fInitialDriveForce: 0.42,
    fInitialDriveMaxFlatVel: 180,
    fTractionCurveMax: 2.7,
    fTractionCurveMin: 2.4,
    fBrakeForce: 1.2,
    fSuspensionForce: 2.6,
    fMass: 1600,
  },
  sports: {
    fInitialDriveForce: 0.36,
    fInitialDriveMaxFlatVel: 165,
    fTractionCurveMax: 2.55,
    fBrakeForce: 1.1,
    fSteeringLock: 42,
    fMass: 1500,
  },
  drift: {
    fDriveBiasFront: 0,
    fTractionCurveMax: 1.9,
    fTractionCurveMin: 1.55,
    fLowSpeedTractionLossMult: 1.5,
    fTractionLossMult: 1.3,
    fInitialDriveForce: 0.4,
    fSteeringLock: 55,
    fHandBrakeForce: 1.1,
  },
  offroad: {
    fSuspensionForce: 1.4,
    fSuspensionUpperLimit: 0.2,
    fSuspensionLowerLimit: -0.2,
    fSuspensionRaise: 0.05,
    fTractionLossMult: 0.7,
    fInitialDriveForce: 0.3,
    fMass: 2200,
  },
  muscle: {
    fDriveBiasFront: 0,
    fInitialDriveForce: 0.38,
    fInitialDriveMaxFlatVel: 155,
    fTractionCurveMax: 2.2,
    fMass: 1900,
    fBrakeForce: 0.95,
  },
  lowrider: {
    fSuspensionForce: 1.2,
    fSuspensionRaise: -0.04,
    fInitialDriveMaxFlatVel: 130,
    fInitialDriveForce: 0.26,
    fMass: 2000,
  },
  track: {
    fSuspensionForce: 3.0,
    fAntiRollBarForce: 1.2,
    fTractionCurveMax: 2.8,
    fBrakeForce: 1.35,
    fSteeringLock: 38,
    fInitialDriveForce: 0.4,
  },
  rally: {
    fSuspensionForce: 1.8,
    fTractionLossMult: 0.85,
    fInitialDriveForce: 0.35,
    fSteeringLock: 48,
    fDriveBiasFront: 0.45,
  },
}

export function applyStyle(h: HandlingData, style: HandlingStyle): HandlingData {
  return { ...h, ...STYLE_PATCH[style] }
}

/** Rough in-game estimates for the sidebar. */
export function estimateStats(h: HandlingData) {
  const mph = Math.round(h.fInitialDriveMaxFlatVel * 0.82)
  const drivetrain = drivetrainOf(h)
  return {
    speedMph: mph,
    massKg: Math.round(h.fMass),
    grip: Number(h.fTractionCurveMax.toFixed(2)),
    brakes: Number(h.fBrakeForce.toFixed(2)),
    gears: h.nInitialDriveGears,
    drivetrain: drivetrain === 'fwd' ? 'Front Wheel Drive' : drivetrain === 'rwd' ? 'Rear Wheel Drive' : 'All Wheel Drive',
  }
}

type TextField = 'strModelFlags' | 'strHandlingFlags' | 'strDamageFlags' | 'AIHandling'
type NumberField = Exclude<keyof HandlingData, TextField | 'handlingName'>

/** Fields the game reads as element text (`<strModelFlags>440010</strModelFlags>`). */
const TEXT_FIELDS: TextField[] = ['strModelFlags', 'strHandlingFlags', 'strDamageFlags', 'AIHandling']
const INTEGERS = new Set<keyof HandlingData>(['nInitialDriveGears', 'nMonetaryValue'])
const VECTORS: Record<string, [NumberField, NumberField, NumberField]> = {
  vecCentreOfMassOffset: ['fCentreOfMassOffsetX', 'fCentreOfMassOffsetY', 'fCentreOfMassOffsetZ'],
  vecInertiaMultiplier: ['fInertiaMultiplierX', 'fInertiaMultiplierY', 'fInertiaMultiplierZ'],
}
const VECTOR_FIELDS = new Set<string>(Object.values(VECTORS).flat())

/** Plain `value="…"` fields, in the order of the vanilla handling.meta. */
const NUMBER_FIELDS = (Object.keys(DEFAULT_HANDLING) as (keyof HandlingData)[]).filter(
  (k): k is NumberField => k !== 'handlingName' && !TEXT_FIELDS.includes(k as TextField) && !VECTOR_FIELDS.has(k),
)

const formatNumber = (key: keyof HandlingData, v: number) => (INTEGERS.has(key) ? String(Math.round(v)) : v.toFixed(6))

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** A complete handling.meta for `h`. */
export function serializeHandling(h: HandlingData): string {
  const value = (k: NumberField) => `      <${k} value="${formatNumber(k, h[k])}" />`
  const vector = (tag: string) => {
    const [x, y, z] = VECTORS[tag].map((k) => h[k].toFixed(6))
    return `      <${tag} x="${x}" y="${y}" z="${z}" />`
  }
  const text = (k: TextField | 'handlingName') => `      <${k}>${escapeXml(h[k])}</${k}>`
  const drive = NUMBER_FIELDS.indexOf('fDriveBiasFront')
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '',
    '<CHandlingDataMgr>',
    '  <HandlingData>',
    '    <Item type="CHandlingData">',
    text('handlingName'),
    ...NUMBER_FIELDS.slice(0, drive).map(value),
    ...Object.keys(VECTORS).map(vector),
    ...NUMBER_FIELDS.slice(drive).map(value),
    ...TEXT_FIELDS.map(text),
    '      <SubHandlingData>',
    '        <Item type="NULL" />',
    '        <Item type="NULL" />',
    '        <Item type="NULL" />',
    '      </SubHandlingData>',
    '    </Item>',
    '  </HandlingData>',
    '</CHandlingDataMgr>',
    '',
  ].join('\n')
}

/** A loaded handling.meta: every vehicle in it, and the file itself to edit in place. */
export interface HandlingFile {
  xml: string
  vehicles: HandlingData[]
}

const parseXml = (xml: string) => {
  const doc = new DOMParser().parseFromString(xml.replace(/^\uFEFF/, '').trimStart(), 'text/xml')
  const error = doc.querySelector('parsererror')
  if (error) throw new Error(error.textContent?.split('\n').find((l) => /error/i.test(l)) ?? 'Invalid XML')
  return doc
}

const vehicleItems = (doc: Document) => [...doc.querySelectorAll('HandlingData > Item')].filter((el) => el.querySelector(':scope > handlingName'))

/** Text fields are element text in the game's files; older exports of this tool used `value`. */
const readText = (item: Element, tag: string) => {
  const el = item.querySelector(`:scope > ${tag}`)
  return el ? el.textContent?.trim() || el.getAttribute('value') : null
}

function readVehicle(item: Element): HandlingData {
  const h = { ...DEFAULT_HANDLING }
  h.handlingName = readText(item, 'handlingName') || h.handlingName
  const number = (raw: string | null | undefined, key: NumberField) => {
    const n = raw == null || raw === '' ? NaN : Number(raw)
    if (Number.isFinite(n)) h[key] = INTEGERS.has(key) ? Math.round(n) : n
  }
  for (const key of NUMBER_FIELDS) number(item.querySelector(`:scope > ${key}`)?.getAttribute('value'), key)
  for (const [tag, keys] of Object.entries(VECTORS)) {
    const el = item.querySelector(`:scope > ${tag}`)
    keys.forEach((key, i) => number(el?.getAttribute('xyz'[i]), key))
  }
  for (const key of TEXT_FIELDS) h[key] = readText(item, key) || h[key]
  return h
}

export function parseHandlingFile(xml: string): HandlingFile {
  const vehicles = vehicleItems(parseXml(xml)).map(readVehicle)
  if (!vehicles.length) throw new Error('No vehicle found: expected <HandlingData><Item type="CHandlingData">')
  return { xml, vehicles }
}

/**
 * Writes `h` over one vehicle of a loaded file. Everything the editor doesn't show
 * (other vehicles, SubHandlingData, extra fields, comments) stays as it was.
 */
export function patchHandlingFile(file: HandlingFile, index: number, h: HandlingData): string {
  const doc = parseXml(file.xml)
  const item = vehicleItems(doc)[index]
  const element = (tag: string) => {
    let el = item.querySelector(`:scope > ${tag}`)
    if (!el) {
      el = doc.createElement(tag)
      const next = item.querySelector(':scope > SubHandlingData')
      item.insertBefore(el, next)
      item.insertBefore(doc.createTextNode('\n      '), next)
    }
    return el
  }
  const before = file.vehicles[index]
  for (const key of NUMBER_FIELDS) if (h[key] !== before[key]) element(key).setAttribute('value', formatNumber(key, h[key]))
  for (const [tag, keys] of Object.entries(VECTORS)) {
    if (keys.some((k) => h[k] !== before[k])) keys.forEach((k, i) => element(tag).setAttribute('xyz'[i], h[k].toFixed(6)))
  }
  for (const key of ['handlingName', ...TEXT_FIELDS] as const) {
    const el = item.querySelector(`:scope > ${key}`)
    if (h[key] === before[key] && !el?.hasAttribute('value')) continue
    const target = element(key)
    target.removeAttribute('value')
    target.textContent = h[key]
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(doc.documentElement)}\n`
}

const luaString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ')}"`

/** Values for the in-game test command, grouped by the native that writes them. */
export function handlingLua(h: HandlingData): string {
  const name = luaString(h.handlingName.toLowerCase())
  const row = (k: NumberField) => `    ${k} = ${INTEGERS.has(k) ? Math.round(h[k]) : `${Number(h[k].toFixed(6))}${Number.isInteger(Number(h[k].toFixed(6))) ? '.0' : ''}`},`
  const live = NUMBER_FIELDS.filter((k) => k !== 'nMonetaryValue' && !k.startsWith('fSeatOffset'))
  return `-- Values tested by /tryhandling. The ones the game loads are in handling.meta.
HandlingName = ${name}
Handling = {
${live.map(row).join('\n')}
${Object.entries(VECTORS)
  .map(([tag, keys]) => `    ${tag} = vector3(${keys.map((k) => h[k].toFixed(4)).join(', ')}),`)
  .join('\n')}
}
`
}

/** Applies the values to the car you sit in, without restarting; saves the old ones to undo it. */
export const HANDLING_CLIENT_LUA = `-- Generated by LABSEVE7 Map Studio
local CLASS = "CHandlingData"
local saved = {} -- [vehicle] = original values

local function read(vehicle, field, sample)
    if type(sample) == "vector3" then return GetVehicleHandlingVector(vehicle, CLASS, field) end
    if math.type(sample) == "integer" then return GetVehicleHandlingInt(vehicle, CLASS, field) end
    return GetVehicleHandlingFloat(vehicle, CLASS, field)
end

local function write(vehicle, values)
    for field, value in pairs(values) do
        if type(value) == "vector3" then
            SetVehicleHandlingVector(vehicle, CLASS, field, value)
        elseif math.type(value) == "integer" then
            SetVehicleHandlingInt(vehicle, CLASS, field, value)
        else
            SetVehicleHandlingFloat(vehicle, CLASS, field, value)
        end
    end
    -- The game only recalculates the top speed and gears after this call.
    ModifyVehicleTopSpeed(vehicle, 1.0)
end

local function notify(text)
    BeginTextCommandThefeedPost("STRING")
    AddTextComponentSubstringPlayerName(text)
    EndTextCommandThefeedPostTicker(false, false)
end

RegisterNetEvent("handling:try", function(reset)
    local vehicle = GetVehiclePedIsIn(PlayerPedId(), false)
    if vehicle == 0 then return notify("Get in a vehicle first.") end
    if reset then
        if not saved[vehicle] then return notify("This vehicle has its own handling.") end
        write(vehicle, saved[vehicle])
        saved[vehicle] = nil
        return notify("Original handling restored.")
    end
    if not saved[vehicle] then
        saved[vehicle] = {}
        for field, value in pairs(Handling) do saved[vehicle][field] = read(vehicle, field, value) end
    end
    write(vehicle, Handling)
    notify(("Testing the ~b~%s~s~ handling. /tryhandling reset to undo."):format(HandlingName))
end)
`

/** Registered on the server so only people with the ace permission can use it. */
export const HANDLING_SERVER_LUA = `-- Generated by LABSEVE7 Map Studio
-- /tryhandling         apply this handling to the vehicle you are in
-- /tryhandling reset   restore the vehicle's own values
-- Needs the ace permission: add_ace group.admin command.tryhandling allow
RegisterCommand("tryhandling", function(source, args)
    if source == 0 then return end
    TriggerClientEvent("handling:try", source, args[1] == "reset")
end, true)
`

export const VEHICLE_PRESETS: { id: string; name: string; patch: Partial<HandlingData> }[] = [
  { id: 'adder', name: 'Adder', patch: { handlingName: 'adder', fMass: 1800, fInitialDriveMaxFlatVel: 160, fDriveBiasFront: 0.5 } },
  { id: 'sultan', name: 'Sultan', patch: { handlingName: 'sultan', fMass: 1400, fInitialDriveMaxFlatVel: 145, fDriveBiasFront: 0.5, fInitialDriveForce: 0.28 } },
  { id: 'elegy2', name: 'Elegy RH8', patch: { handlingName: 'elegy2', fMass: 1500, fInitialDriveMaxFlatVel: 150, fDriveBiasFront: 0.5 } },
  { id: 'dominator', name: 'Dominator', patch: { handlingName: 'dominator', fMass: 1700, fDriveBiasFront: 0, fInitialDriveForce: 0.34 } },
  { id: 'comet2', name: 'Comet', patch: { handlingName: 'comet2', fMass: 1400, fDriveBiasFront: 0, fInitialDriveMaxFlatVel: 155 } },
  { id: 'sandking', name: 'Sandking', patch: { handlingName: 'sandking', fMass: 2400, fDriveBiasFront: 0.4, fSuspensionRaise: 0.06, fInitialDriveMaxFlatVel: 120 } },
]

export const STYLE_OPTIONS: { id: HandlingStyle; label: string; hint: string }[] = [
  { id: 'supercar', label: 'Supercar', hint: 'Top speed & grip' },
  { id: 'sports', label: 'Sports', hint: 'Fast and sharp' },
  { id: 'drift', label: 'Drift', hint: 'Easy slides' },
  { id: 'offroad', label: 'Off-road', hint: 'Soft suspension' },
  { id: 'muscle', label: 'Muscle', hint: 'Raw power, RWD' },
  { id: 'lowrider', label: 'Lowrider', hint: 'Low and slow' },
  { id: 'track', label: 'Track', hint: 'Stiff, precise' },
  { id: 'rally', label: 'Rally', hint: 'Loose and fast' },
]

/** Scale basic slider % (50–150) onto a field around its baseline. */
export function scaleField(base: number, percent: number) {
  return base * (percent / 100)
}
