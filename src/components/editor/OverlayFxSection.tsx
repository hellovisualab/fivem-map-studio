import { useState, type ReactNode } from 'react'
import { Sparkles, X } from 'lucide-react'
import { useEditor } from '@/store/useEditor'
import {
  FX_SURFACES,
  MAX_FX_AMOUNT,
  OVERLAY_FX,
  OVERLAY_FX_BY_ID,
  OVERLAY_FX_GROUPS,
  OVERLAY_SCENES,
  overlayFxOf,
  overlayFxUsesColor,
  overlayFxUsesColor2,
  toggleOverlayFx,
  type OverlayFxGroupId,
} from '@/lib/overlayFx'
import { cn } from '@/lib/utils'
import { useRadarSource } from '@/lib/radarSource'
import type { OverlayFx, OverlayFxId } from '@/types'
import { RadarFxPreview } from './RadarFxPreview'
import { OverlayFxPreviewCard } from './OverlayFxPreview'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  )
}

function Slider({ value, onChange, min, max, step = 0.01 }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number }) {
  return <input type="range" className="w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
}

function FxColor({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
        <input className="field-sm min-w-0 font-mono" value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    </Field>
  )
}

/** The effects that are on, each with its own strength. */
function ActiveEffects({ fx, setFx }: { fx: OverlayFx; setFx: (patch: Partial<OverlayFx>) => void }) {
  return (
    <div>
      <span className="label">Active effects</span>
      <div className="space-y-1.5">
        {fx.ids.map((id) => {
          const amount = fx.amounts?.[id] ?? 1
          return (
            <div key={id} className="border-ink-700 bg-ink-900/40 rounded-lg border px-2.5 py-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-ink-100 font-medium">{OVERLAY_FX_BY_ID[id].label}</span>
                <span className="flex items-center gap-1.5">
                  <span className="text-ink-500 font-mono">{Math.round(amount * 100)}%</span>
                  <button
                    type="button"
                    aria-label={`Remove ${OVERLAY_FX_BY_ID[id].label}`}
                    className="text-ink-500 hover:text-ink-100 -mr-1 rounded p-0.5"
                    onClick={() => setFx({ ids: toggleOverlayFx(fx.ids, id) })}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              </div>
              <Slider value={amount} min={0.1} max={MAX_FX_AMOUNT} step={0.05} onChange={(v) => setFx({ amounts: { ...fx.amounts, [id]: v } })} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function OverlayFxSection() {
  const doc = useEditor((s) => s.doc)!
  const { updateDocument } = useEditor.getState()
  const [group, setGroup] = useState<OverlayFxGroupId>('light')
  const fx = overlayFxOf(doc)
  const setFx = (patch: Partial<OverlayFx>) => updateDocument({ overlayFx: { ...fx, ...patch } })
  // Tiles show each effect at full strength, whatever the active mix is.
  const tileFx: OverlayFx = { ...fx, intensity: Math.max(0.7, fx.intensity), speed: 1, amounts: undefined }
  const source = useRadarSource()
  const activeIn = (id: OverlayFxGroupId) => fx.ids.filter((x: OverlayFxId) => OVERLAY_FX_BY_ID[x].group === id).length

  return (
    <div className="border-b border-ink-700/60 px-3 py-3 last:border-b-0">
      <div className="mb-2 flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-ink-500 uppercase">
          <Sparkles className="h-3 w-3" /> Overlay effects
        </p>
        {fx.ids.length > 0 && (
          <button type="button" className="text-[11px] text-ink-400 hover:text-ink-200" onClick={() => setFx({ ids: [] })}>
            Clear
          </button>
        )}
      </div>
      <div className="space-y-2.5">
        <p className="text-[11px] text-ink-500">
          Animated effects the exported NUI page draws over the in-game minimap, the expanded radar and the pause menu map (players toggle them with{' '}
          <span className="font-mono text-ink-400">/minimapoverlay</span>). The previews show your map around the selected element.
        </p>
        {fx.ids.length > 0 && <OverlayFxPreviewCard fx={fx} className="md:hidden" />}

        <div>
          <span className="label">Scenes</span>
          <div className="flex flex-wrap gap-1">
            {OVERLAY_SCENES.map((scene) => {
              const on = scene.fx.ids.length === fx.ids.length && scene.fx.ids.every((id) => fx.ids.includes(id)) && scene.fx.color === fx.color
              return (
                <button
                  key={scene.id}
                  type="button"
                  aria-pressed={on}
                  title={scene.fx.ids.map((id) => OVERLAY_FX_BY_ID[id].label).join(' + ')}
                  onClick={() => setFx({ amounts: undefined, ...scene.fx })}
                  className={cn(
                    'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                    on ? 'border-brand-500/60 bg-brand-500/15 text-ink-100' : 'border-ink-700 text-ink-300 hover:border-ink-500 hover:text-ink-100',
                  )}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: `linear-gradient(135deg, ${scene.fx.color}, ${scene.fx.color2})` }} />
                  {scene.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1 rounded-xl bg-ink-900 p-1" role="tablist" aria-label="Effect groups">
          {OVERLAY_FX_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={group === g.id}
              onClick={() => setGroup(g.id)}
              className={cn('rounded-lg px-1 py-1.5 text-[11px] font-medium transition', group === g.id ? 'bg-ink-700 text-ink-100' : 'text-ink-400 hover:text-ink-200')}
            >
              {g.label}
              {activeIn(g.id) > 0 && <span className="ml-1 text-brand-400">{activeIn(g.id)}</span>}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {OVERLAY_FX.filter((item) => item.group === group).map((item) => {
            const on = fx.ids.includes(item.id)
            return (
              <button
                key={item.id}
                type="button"
                title={item.blurb}
                aria-pressed={on}
                onClick={() => setFx({ ids: toggleOverlayFx(fx.ids, item.id) })}
                className={cn(
                  'rounded-xl border p-2 text-left transition',
                  on ? 'border-brand-500/50 bg-brand-500/10' : 'border-ink-700 bg-ink-900/40 hover:border-ink-500',
                )}
              >
                <div className="mb-1.5 overflow-hidden rounded-md bg-ink-950">
                  <RadarFxPreview fx={tileFx} ids={[item.id]} source={source} fps={30} className="block h-20 w-full" />
                </div>
                <span className="block text-[11px] font-medium text-ink-100">{item.label}</span>
                <span className="block text-[10px] leading-snug text-ink-500">{item.blurb}</span>
              </button>
            )
          })}
        </div>
        {fx.ids.length > 0 && (
          <>
            <ActiveEffects fx={fx} setFx={setFx} />
            <Field label={`Overall intensity · ${Math.round(fx.intensity * 100)}%`}>
              <Slider value={fx.intensity} min={0.15} max={1} onChange={(v) => setFx({ intensity: v })} />
            </Field>
            <Field label={`Speed · ${fx.speed.toFixed(2)}×`}>
              <Slider value={fx.speed} min={0.25} max={3} step={0.05} onChange={(v) => setFx({ speed: v })} />
            </Field>
            {overlayFxUsesColor(fx.ids) && <FxColor label="Effect color" value={fx.color} onChange={(v) => setFx({ color: v })} />}
            {overlayFxUsesColor2(fx.ids) && <FxColor label="Second color" value={fx.color2 ?? ''} onChange={(v) => setFx({ color2: v })} />}
            <div>
              <span className="label">Plays on</span>
              <div className="grid grid-cols-3 gap-1.5">
                {FX_SURFACES.map((s) => {
                  const on = fx.targets?.[s.id] !== false
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="switch"
                      aria-checked={on}
                      onClick={() => setFx({ targets: { radar: true, bigmap: true, pause: true, ...fx.targets, [s.id]: !on } })}
                      className={cn(
                        'rounded-lg border px-1.5 py-1.5 text-left transition',
                        on ? 'border-brand-500/50 bg-brand-500/10 text-ink-100' : 'border-ink-700 text-ink-500 hover:border-ink-500',
                      )}
                    >
                      <span className="block text-[10px] font-semibold">{s.label}</span>
                      <span className="block text-[9px] leading-snug text-ink-500">{s.blurb}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
