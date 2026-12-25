import { useCallback, useRef, useState } from 'react'
import { Loader2, Upload, X } from 'lucide-react'
import { ToolShell } from '@/components/tools/ToolShell'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/Toast'
import {
  collectTextures,
  exportOptimizedZip,
  optimizeAll,
  optimizeTexture,
  STREAM_WARNING_BYTES,
  totals,
  type OptimizePreset,
  type TextureItem,
  type TextureLimit,
} from '@/lib/ytd'
import { canExportTool, recordToolExport } from '@/lib/toolExport'
import { cn, downloadBlob, formatBytes } from '@/lib/utils'

const PRESETS: { id: OptimizePreset; label: string; hint: string }[] = [
  { id: 'quality', label: 'Quality', hint: 'Up to 2K · DXT' },
  { id: 'balanced', label: 'Balanced', hint: 'Up to 1K · good size' },
  { id: 'small', label: 'Small', hint: 'Up to 512 · aggressive' },
]

const LIMITS: { value: string; label: string }[] = [
  { value: '', label: 'Preset' },
  { value: 'original', label: 'Keep original' },
  ...[2048, 1024, 512, 256, 128].map((n) => ({ value: String(n), label: `Max ${n}px` })),
]

const ACCEPT = '.ytd,.zip,.png,.jpg,.jpeg,.webp,.dds'

export function YtdOptimizer() {
  const [items, setItems] = useState<TextureItem[]>([])
  const [preset, setPreset] = useState<OptimizePreset>('balanced')
  const [looseName, setLooseName] = useState('textures')
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const ingest = useCallback(
    async (list: FileList | File[]) => {
      const files = Array.from(list)
      if (!files.length) return
      setBusy(true)
      try {
        const { items: loaded, warnings } = await collectTextures(files)
        for (const w of warnings) toast.info('Note', w)
        if (!loaded.length) {
          toast.error('No textures found', 'Drop .ytd, PNG, JPG, WebP or DDS files, or a ZIP of them.')
          return
        }
        const optimized = await optimizeAll(loaded, preset)
        setItems((current) => [...current, ...optimized])
        toast.success(`Loaded ${optimized.length} texture${optimized.length === 1 ? '' : 's'}`)
      } catch (e) {
        toast.error('Import failed', (e as Error).message)
      } finally {
        setBusy(false)
        // Picking the same file again must fire `change`.
        if (fileRef.current) fileRef.current.value = ''
      }
    },
    [preset],
  )

  const reoptimize = async (next: OptimizePreset) => {
    setPreset(next)
    if (!items.length) return
    setBusy(true)
    try {
      setItems(await optimizeAll(items, next))
    } catch (e) {
      toast.error('Could not optimize', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const setLimit = (id: string, value: string) => {
    const limit: TextureLimit | undefined = value === '' ? undefined : value === 'original' ? 'original' : Number(value)
    setItems((current) => current.map((item) => (item.id === id ? optimizeTexture({ ...item, limit }, preset) : item)))
  }

  const doExport = async () => {
    if (!items.length) {
      toast.error('Nothing to export', 'Add textures first.')
      return
    }
    if (!canExportTool()) return
    setBusy(true)
    try {
      const { blob, packs } = await exportOptimizedZip(items, looseName)
      downloadBlob(blob, 'optimized_textures.zip')
      const heavy = packs.filter((p) => p.file.length > STREAM_WARNING_BYTES)
      if (heavy.length) toast.info('Large .ytd', `${heavy.map((p) => p.name).join(', ')} is over 16 MB; the game may struggle to stream it.`)
      await recordToolExport('YTD Optimizer')
    } catch (e) {
      toast.error('Export failed', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const sum = totals(items)

  return (
    <ToolShell
      title="YTD Optimizer"
      subtitle={items.length ? `${items.length} textures · ${sum.label}` : 'Drop textures to begin'}
      onExport={() => void doExport()}
      exportLoading={busy}
      exportDisabled={!items.length}
    >
      {!items.length ? (
        <div className="flex min-h-full flex-col items-center justify-center px-4 py-16">
          <h1 className="text-3xl font-extrabold tracking-tight">YTD Optimizer</h1>
          <p className="mt-2 max-w-lg text-center text-ink-400">
            Optimize your GTA V <span className="text-brand-400">.ytd</span> textures with one-click quality presets, or fine-tune every texture by hand.
          </p>
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDrag(false)
              void ingest(e.dataTransfer.files)
            }}
            onClick={() => fileRef.current?.click()}
            className={cn(
              'mt-10 flex w-full max-w-xl cursor-pointer flex-col items-center rounded-3xl border-2 border-dashed px-8 py-16 text-center transition',
              drag ? 'border-brand-500 bg-brand-500/10' : 'border-ink-700 bg-ink-900/40 hover:border-ink-500',
            )}
          >
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => e.target.files && void ingest(e.target.files)}
            />
            {busy ? (
              <Loader2 className="h-10 w-10 animate-spin text-brand-400" />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500/15 text-brand-400">
                <Upload className="h-7 w-7" />
              </div>
            )}
            <p className="mt-4 text-lg font-semibold">
              Drop your <span className="text-brand-400">.ytd</span> / texture pack here
            </p>
            <p className="mt-1 text-sm text-ink-500">or click to browse · max 500 MB</p>
            <p className="mt-6 text-[11px] text-ink-600">Files aren't kept. Everything stays in this browser tab.</p>
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => void reoptimize(p.id)}
                className={cn(
                  'rounded-xl border px-3 py-2 text-left text-sm transition',
                  preset === p.id ? 'border-brand-500 bg-brand-500/15 text-brand-300' : 'border-ink-700 bg-ink-900 text-ink-300',
                )}
              >
                <p className="font-semibold">{p.label}</p>
                <p className="text-[11px] text-ink-500">{p.hint}</p>
              </button>
            ))}
            <Button variant="outline" size="sm" className="ml-auto" disabled={busy} onClick={() => fileRef.current?.click()}>
              Add more
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setItems([])}>
              Clear
            </Button>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => e.target.files && void ingest(e.target.files)}
            />
          </div>

          <div className="panel flex flex-wrap items-center gap-4 px-4 py-3 text-sm">
            <span className="text-ink-400">Saved {formatBytes(sum.saved)}</span>
            <span className="font-medium text-ink-200">{sum.label}</span>
            {busy && <Loader2 className="h-4 w-4 animate-spin text-brand-400" />}
            {items.some((i) => !i.pack) && (
              <label className="ml-auto flex items-center gap-2 text-xs text-ink-400">
                Pack images into
                <input className="field-sm w-36 font-mono" value={looseName} onChange={(e) => setLooseName(e.target.value)} />
                .ytd
              </label>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <div key={item.id} className="panel overflow-hidden">
                <div className="aspect-square bg-ink-900">
                  {item.previewUrl ? (
                    <img src={item.previewUrl} alt={item.name} className="h-full w-full object-contain" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-ink-500">{item.format} / no preview</div>
                  )}
                </div>
                <div className="space-y-1.5 p-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 truncate font-medium text-ink-200" title={item.name}>
                      {item.name}
                    </p>
                    <button type="button" aria-label={`Remove ${item.name}`} className="text-ink-500 hover:text-ink-200" onClick={() => setItems((c) => c.filter((x) => x.id !== item.id))}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="truncate text-ink-500">{item.pack ? `${item.pack}.ytd` : `${item.format} image`}</p>
                  <p className="text-ink-500">
                    {item.width}×{item.height} {item.format} · {formatBytes(item.originalBytes)}
                  </p>
                  {item.output && (
                    <p className="text-brand-300">
                      {item.output.texture.width}×{item.output.texture.height} {item.output.format} · {formatBytes(item.output.bytes)}
                    </p>
                  )}
                  {item.output?.note && <p className="text-amber-300">{item.output.note}</p>}
                  <select className="field-sm w-full" aria-label={`Size limit for ${item.name}`} value={item.limit ?? ''} onChange={(e) => setLimit(item.id, e.target.value)}>
                    {LIMITS.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </ToolShell>
  )
}
