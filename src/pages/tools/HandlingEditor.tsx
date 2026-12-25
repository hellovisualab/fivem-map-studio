import { useMemo, useRef, useState, type ReactNode } from 'react'
import JSZip from 'jszip'
import { Copy, Upload } from 'lucide-react'
import { ToolShell } from '@/components/tools/ToolShell'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/Toast'
import {
  DEFAULT_HANDLING,
  HANDLING_CLIENT_LUA,
  HANDLING_SERVER_LUA,
  STYLE_OPTIONS,
  VEHICLE_PRESETS,
  applyStyle,
  drivetrainOf,
  estimateStats,
  handlingLua,
  parseHandlingFile,
  patchHandlingFile,
  scaleField,
  serializeHandling,
  type Drivetrain,
  type HandlingData,
  type HandlingFile,
  type HandlingStyle,
} from '@/lib/handling'
import { canExportTool, recordToolExport } from '@/lib/toolExport'
import { cn, downloadBlob, slugify } from '@/lib/utils'

type NumberKey = { [K in keyof HandlingData]: HandlingData[K] extends number ? K : never }[keyof HandlingData]

const DRIVE_BIAS: Record<Drivetrain, number> = { fwd: 1, awd: 0.5, rwd: 0 }

const ADVANCED: [string, [NumberKey, string][]][] = [
  [
    'Engine',
    [
      ['fInitialDriveForce', 'Drive force'],
      ['fInitialDriveMaxFlatVel', 'Max flat velocity'],
      ['nInitialDriveGears', 'Gears'],
      ['fDriveInertia', 'Drive inertia'],
      ['fClutchChangeRateScaleUpShift', 'Upshift rate'],
      ['fClutchChangeRateScaleDownShift', 'Downshift rate'],
      ['fDriveBiasFront', 'Drive bias (0 rear, 1 front)'],
      ['fInitialDragCoeff', 'Drag'],
    ],
  ],
  [
    'Brakes and steering',
    [
      ['fBrakeForce', 'Brake force'],
      ['fBrakeBiasFront', 'Brake bias front'],
      ['fHandBrakeForce', 'Handbrake'],
      ['fSteeringLock', 'Steering lock'],
    ],
  ],
  [
    'Traction',
    [
      ['fTractionCurveMax', 'Traction max'],
      ['fTractionCurveMin', 'Traction min'],
      ['fTractionCurveLateral', 'Lateral curve'],
      ['fTractionBiasFront', 'Traction bias front'],
      ['fTractionLossMult', 'Traction loss off-road'],
      ['fLowSpeedTractionLossMult', 'Low speed traction loss'],
    ],
  ],
  [
    'Suspension',
    [
      ['fSuspensionForce', 'Force'],
      ['fSuspensionRaise', 'Raise'],
      ['fSuspensionCompDamp', 'Compression damping'],
      ['fSuspensionReboundDamp', 'Rebound damping'],
      ['fSuspensionUpperLimit', 'Upper limit'],
      ['fSuspensionLowerLimit', 'Lower limit'],
      ['fSuspensionBiasFront', 'Bias front'],
      ['fAntiRollBarForce', 'Anti-roll bar'],
    ],
  ],
  [
    'Body',
    [
      ['fMass', 'Mass (kg)'],
      ['fCentreOfMassOffsetZ', 'Centre of mass height'],
      ['fCollisionDamageMult', 'Collision damage'],
      ['fDeformationDamageMult', 'Deformation'],
      ['fEngineDamageMult', 'Engine damage'],
      ['fPetrolTankVolume', 'Fuel tank'],
    ],
  ],
]

/** Keeps what is being typed ("-", "0.") and only reports complete numbers. */
function NumberField({ label, value, integer, onChange }: { label: ReactNode; value: number; integer?: boolean; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input
        className="field field-sm"
        type="number"
        step="any"
        value={draft ?? String(Number(value.toFixed(6)))}
        onChange={(e) => {
          setDraft(e.target.value)
          const n = e.target.valueAsNumber
          if (Number.isFinite(n)) onChange(integer ? Math.max(1, Math.round(n)) : n)
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  )
}

type SliderKey = 'speed' | 'grip' | 'brakes' | 'weight'

/** Fields each basic slider scales. */
const SLIDER_FIELDS: Record<SliderKey, (keyof HandlingData & `f${string}`)[]> = {
  speed: ['fInitialDriveMaxFlatVel', 'fInitialDriveForce'],
  grip: ['fTractionCurveMax', 'fTractionCurveMin'],
  brakes: ['fBrakeForce'],
  weight: ['fMass'],
}
const NEUTRAL: Record<SliderKey, number> = { speed: 100, grip: 100, brakes: 100, weight: 100 }

const without = <T extends object>(o: T, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k))) as T

export function HandlingEditor() {
  // The result is always base → style → sliders → single values typed by hand.
  const [base, setBase] = useState<HandlingData>({ ...DEFAULT_HANDLING })
  const [style, setStyle] = useState<HandlingStyle | null>(null)
  const [sliders, setSliders] = useState(NEUTRAL)
  const [edits, setEdits] = useState<Partial<HandlingData>>({})
  const [file, setFile] = useState<{ data: HandlingFile; name: string; index: number } | null>(null)
  const [presetName, setPresetName] = useState('Untitled Preset')
  const [mode, setMode] = useState<'basic' | 'advanced'>('basic')
  const [busy, setBusy] = useState(false)
  const [includeTest, setIncludeTest] = useState(true)
  const fileRef = useRef<HTMLInputElement>(null)

  const handling = useMemo<HandlingData>(() => {
    const styled = style ? applyStyle(base, style) : { ...base }
    for (const [key, fields] of Object.entries(SLIDER_FIELDS) as [SliderKey, (typeof SLIDER_FIELDS)[SliderKey]][]) {
      for (const f of fields) styled[f] = scaleField(styled[f], sliders[key])
    }
    return { ...styled, ...edits }
  }, [base, style, sliders, edits])

  const stats = useMemo(() => estimateStats(handling), [handling])
  const drive = drivetrainOf(handling)
  const edit = (patch: Partial<HandlingData>) => setEdits((e) => ({ ...e, ...patch }))

  /** Starts over from a vehicle, dropping every change made on the previous one. */
  const start = (vehicle: HandlingData, name: string) => {
    setBase(vehicle)
    setStyle(null)
    setSliders(NEUTRAL)
    setEdits({})
    setPresetName(`${name} Preset`)
  }

  const moveSlider = (key: SliderKey, value: number) => {
    setSliders((s) => ({ ...s, [key]: value }))
    setEdits((e) => without(e, SLIDER_FIELDS[key]))
  }

  const loadFile = async (upload: File) => {
    try {
      const data = parseHandlingFile(await upload.text())
      setFile({ data, name: upload.name, index: 0 })
      start(data.vehicles[0], data.vehicles[0].handlingName)
      toast.success('Handling loaded', data.vehicles.length > 1 ? `${data.vehicles.length} vehicles in the file` : data.vehicles[0].handlingName)
    } catch (e) {
      toast.error('Could not read handling.meta', (e as Error).message)
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const exportZip = async () => {
    if (!handling.handlingName.trim()) {
      toast.error('Vehicle name missing', 'Type the handling name of the vehicle this file is for.')
      return
    }
    if (!canExportTool()) return
    setBusy(true)
    try {
      const xml = file ? patchHandlingFile(file.data, file.index, handling) : serializeHandling(handling)
      const zip = new JSZip()
      const root = zip.folder(`handling_${slugify(handling.handlingName)}`)!
      root.file('handling.meta', xml)
      root.file(
        'fxmanifest.lua',
        `fx_version 'cerulean'\ngame 'gta5'\nlua54 'yes'\n\nname '${slugify(handling.handlingName)} handling'\ndescription 'Generated by LABSEVE7 Map Studio'\n\nfiles {\n    'handling.meta'\n}\n\ndata_file 'HANDLING_FILE' 'handling.meta'\n${includeTest ? "\nclient_scripts {\n    'handling.lua',\n    'client.lua'\n}\nserver_script 'server.lua'\n" : ''}`,
      )
      if (includeTest) {
        root.file('handling.lua', handlingLua(handling))
        root.file('client.lua', HANDLING_CLIENT_LUA)
        root.file('server.lua', HANDLING_SERVER_LUA)
      }
      root.file(
        'README.md',
        `# ${handling.handlingName} handling\n\n1. Drop this folder into your server's \`resources/\`\n2. Add \`ensure handling_${slugify(handling.handlingName)}\` to \`server.cfg\`, after the vehicle's own resource\n${
          includeTest
            ? '\n## Test it live\nSit in any vehicle and type `/tryhandling` to feel these values without a restart, and\n`/tryhandling reset` to undo it. Only you feel the change. It needs the ace permission\n`command.tryhandling` (`add_ace group.admin command.tryhandling allow`).\n'
            : ''
        }`,
      )
      downloadBlob(await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), `${slugify(handling.handlingName)}_handling.zip`)
      await recordToolExport('Handling Editor')
    } catch (e) {
      toast.error('Export failed', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.info('Copied')
    } catch {
      toast.error('Could not copy', text)
    }
  }

  return (
    <ToolShell title="Handling Editor" subtitle={presetName} onExport={() => void exportZip()} exportLoading={busy}>
      <div className="mx-auto grid max-w-6xl gap-6 p-4 lg:grid-cols-[1fr_320px] lg:p-6">
        <div className="space-y-5">
          <label className="block">
            <span className="label">Vehicle name</span>
            <input
              className="field"
              value={handling.handlingName}
              onChange={(e) => {
                const v = e.target.value
                edit({ handlingName: v })
                setPresetName(`${v || 'Untitled'} Preset`)
              }}
            />
          </label>

          <div>
            <span className="label">Base handling</span>
            <div className="flex flex-wrap gap-2">
              <input
                className="field max-w-xs"
                list="vehicle-presets"
                placeholder="Search GTA V vehicle…"
                onChange={(e) => {
                  const p = VEHICLE_PRESETS.find((x) => x.id === e.target.value || x.name.toLowerCase() === e.target.value.toLowerCase())
                  if (p) {
                    setFile(null)
                    start({ ...DEFAULT_HANDLING, ...p.patch }, p.name)
                  }
                }}
              />
              <datalist id="vehicle-presets">
                {VEHICLE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </datalist>
              <Button variant="outline" onClick={() => fileRef.current?.click()}>
                <Upload className="h-4 w-4" /> Load from file
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".meta,.xml,text/xml"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && void loadFile(e.target.files[0])}
              />
            </div>
            {file && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-400">
                <span className="truncate font-mono">{file.name}</span>
                {file.data.vehicles.length > 1 && (
                  <select
                    className="field-sm"
                    aria-label="Vehicle to edit"
                    value={file.index}
                    onChange={(e) => {
                      const index = Number(e.target.value)
                      setFile({ ...file, index })
                      start(file.data.vehicles[index], file.data.vehicles[index].handlingName)
                    }}
                  >
                    {file.data.vehicles.map((v, i) => (
                      <option key={i} value={i}>
                        {v.handlingName}
                      </option>
                    ))}
                  </select>
                )}
                <span className="text-ink-500">Everything this editor doesn't show stays as it is in your file.</span>
              </div>
            )}
          </div>

          <div>
            <span className="label">Drivetrain</span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['fwd', 'Front Wheel Drive'],
                  ['awd', 'All Wheel Drive'],
                  ['rwd', 'Rear Wheel Drive'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => edit({ fDriveBiasFront: DRIVE_BIAS[id] })}
                  className={cn(
                    'rounded-xl border px-3 py-3 text-sm font-medium transition',
                    drive === id ? 'border-brand-500 bg-brand-500/15 text-brand-300' : 'border-ink-700 bg-ink-900 text-ink-300 hover:border-ink-500',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="label">Style override</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {STYLE_OPTIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setStyle(style === s.id ? null : s.id)
                    setEdits((e) => ({ ...(e.handlingName !== undefined ? { handlingName: e.handlingName } : {}) }))
                  }}
                  className={cn(
                    'rounded-xl border px-3 py-3 text-left transition',
                    style === s.id ? 'border-brand-500 bg-brand-500/10' : 'border-ink-700 bg-ink-900 hover:border-ink-500',
                  )}
                >
                  <p className="text-sm font-semibold text-ink-100">{s.label}</p>
                  <p className="text-[11px] text-ink-500">{s.hint}</p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="label mb-0">Tuning</span>
              <div className="flex rounded-lg border border-ink-700 p-0.5 text-xs">
                <button
                  type="button"
                  className={cn('rounded-md px-2.5 py-1', mode === 'basic' ? 'bg-brand-500/20 text-brand-300' : 'text-ink-400')}
                  onClick={() => setMode('basic')}
                >
                  Basic
                </button>
                <button
                  type="button"
                  className={cn('rounded-md px-2.5 py-1', mode === 'advanced' ? 'bg-brand-500/20 text-brand-300' : 'text-ink-400')}
                  onClick={() => setMode('advanced')}
                >
                  Advanced
                </button>
              </div>
            </div>

            {mode === 'basic' ? (
              <div className="space-y-4 rounded-2xl border border-ink-700 bg-ink-900/50 p-4">
                {(
                  [
                    ['speed', 'Speed'],
                    ['grip', 'Grip'],
                    ['brakes', 'Brakes'],
                    ['weight', 'Weight'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block">
                    <div className="mb-1 flex justify-between text-xs text-ink-400">
                      <span>{label}</span>
                      <span>{sliders[key]}%</span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={150}
                      value={sliders[key]}
                      onChange={(e) => moveSlider(key, Number(e.target.value))}
                      className="w-full"
                    />
                  </label>
                ))}
              </div>
            ) : (
              <div className="space-y-5 rounded-2xl border border-ink-700 bg-ink-900/50 p-4">
                {ADVANCED.map(([title, fields]) => (
                  <div key={title}>
                    <p className="mb-2 text-xs font-semibold text-ink-300">{title}</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {fields.map(([key, label]) => (
                        <NumberField key={key} label={label} value={handling[key]} integer={key === 'nInitialDriveGears'} onChange={(v) => edit({ [key]: v })} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="panel p-4">
            <p className="text-xs font-semibold tracking-wider text-ink-500 uppercase">Estimated in-game stats</p>
            <dl className="mt-3 space-y-2 text-sm">
              {[
                ['Speed', `~${stats.speedMph} MPH`],
                ['Mass', `${stats.massKg} kg`],
                ['Grip', String(stats.grip)],
                ['Brakes', String(stats.brakes)],
                ['Gears', String(stats.gears)],
                ['Drivetrain', stats.drivetrain],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-ink-500">{k}</dt>
                  <dd className="font-medium text-ink-200">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="panel p-4">
            <p className="text-xs font-semibold tracking-wider text-ink-500 uppercase">Test it in game</p>
            <p className="mt-2 text-xs text-ink-400">
              The exported resource adds this command: sit in any vehicle, run it and drive with these values right away. Admins only (ace{' '}
              <code className="text-brand-300">command.tryhandling</code>).
            </p>
            {['/tryhandling', '/tryhandling reset'].map((command) => (
              <div key={command} className="mt-2 flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 font-mono text-sm">
                <span className="flex-1 truncate">{command}</span>
                <button type="button" aria-label={`Copy ${command}`} className="text-ink-400 hover:text-brand-300" onClick={() => void copy(command)}>
                  <Copy className="h-4 w-4" />
                </button>
              </div>
            ))}
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-ink-300">
              <input type="checkbox" className="accent-brand-500" checked={includeTest} onChange={(e) => setIncludeTest(e.target.checked)} />
              Include the test command in the export
            </label>
          </div>
        </aside>
      </div>
    </ToolShell>
  )
}
