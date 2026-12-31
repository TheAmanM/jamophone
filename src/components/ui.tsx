import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { FolderOpen, Minus, Plus, X, type LucideIcon } from 'lucide-react'
import { instrumentOf, STEPS_PER_BAR, type Layer } from '../model'
import { musicalEvents } from '../notes'
import { useApp } from '../app-state'
import { readProjectFile } from '../project-file'
import { ariaKeys, compact, readable } from '../shortcuts'

export const vars = (v: Record<string, string | number>) => v as CSSProperties

export const Mark = ({ size = 26 }: { size?: number }) => <img src="/favicon.svg" width={size} height={size} alt="" draggable={false} />

/* ---------- Buttons ---------- */

/** A tooltip that ends with the shortcut, if there is one. */
export const tipText = (tip: string, keys?: string) => (keys ? `${tip}  ${readable(keys)}` : tip)

export function Keycap({ children, hint = false }: { children: string; hint?: boolean }) {
  return <kbd className={hint ? 'key-hint' : undefined} aria-hidden={hint || undefined}>{children}</kbd>
}

/** A tiny keycap over the corner of a control. Its parent needs a position. */
export function KeyHint({ keys }: { keys?: string }) {
  const { settings } = useApp()
  return keys && settings.shortcutHints ? <Keycap hint>{compact(keys)}</Keycap> : null
}

/** A button with a tooltip. Given shortcut keys, it teaches them in the tooltip and a keycap. */
export function TipButton({ tip, keys, children, ...props }: Omit<ComponentProps<'button'>, 'type'> & { tip: string; keys?: string }) {
  return (
    <button type="button" {...props} data-tip={tipText(tip, keys)} aria-keyshortcuts={keys && ariaKeys(keys)}>
      {children}<KeyHint keys={keys} />
    </button>
  )
}

export function IconButton({ icon: Icon, label, keys, pressed, onClick, disabled, size = 18 }: {
  icon: LucideIcon; label: string; keys?: string; pressed?: boolean; onClick: () => void; disabled?: boolean; size?: number
}) {
  return (
    <TipButton className="icon-btn" tip={label} keys={keys} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <Icon size={size} aria-hidden />
    </TipButton>
  )
}

export function OpenFileButton() {
  const { importProject, projects, toast } = useApp()
  const input = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)

  async function open(picker: HTMLInputElement) {
    const file = picker.files?.[0]
    picker.value = ''
    if (!file) return
    setReading(true)
    try {
      const copy = await readProjectFile(file, projects)
      if (picker.isConnected) importProject(copy)
    } catch (error) {
      if (picker.isConnected) toast(error instanceof Error ? error.message : 'Can’t open this file.')
    } finally {
      setReading(false)
    }
  }

  return <>
    <button type="button" className="btn open-file" disabled={reading} onClick={() => input.current?.click()}>
      <FolderOpen size={17} aria-hidden /><span>{reading ? 'Opening…' : 'Import from file'}</span>
    </button>
    <input hidden type="file" accept=".json,application/json" ref={input} onChange={(e) => void open(e.currentTarget)} />
  </>
}

export function Stepper({ label, unit, value, min, max, onChange, keys, ref }: {
  label: string; unit: string; value: number; min: number; max: number; onChange: (n: number) => void
  keys?: { lower: string; raise: string; edit?: string }; ref?: Ref<HTMLInputElement>
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const id = useId(), name = label.toLowerCase()
  const set = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n) || min)))
  const commit = () => { if (draft !== null) set(Number(draft)); setDraft(null) }
  return (
    <div className="stepper">
      <TipButton tip={`Lower ${name}`} keys={keys?.lower} aria-label={`Lower ${name}`} disabled={value <= min} onClick={() => set(value - 1)}><Minus size={14} aria-hidden /></TipButton>
      <label htmlFor={id} data-tip={keys?.edit && tipText(`Type a ${name}`, keys.edit)}>
        <span>{label}</span>
        <span className="stepper-value">
          <input id={id} ref={ref} aria-keyshortcuts={keys?.edit && ariaKeys(keys.edit)} inputMode="numeric" value={draft ?? value} style={vars({ '--digits': Math.max(1, String(draft ?? value).length) })} onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))} onFocus={(e) => e.target.select()} onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = String(value); setDraft(null); requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur()) }
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setDraft(null); set(value + (e.key === 'ArrowUp' ? 1 : -1)) }
            }} /><span>{unit}</span>
        </span>
        <KeyHint keys={keys?.edit} />
      </label>
      <TipButton tip={`Raise ${name}`} keys={keys?.raise} aria-label={`Raise ${name}`} disabled={value >= max} onClick={() => set(value + 1)}><Plus size={14} aria-hidden /></TipButton>
    </div>
  )
}

export function Range({ label, value, min = 0, max = 100, step = 1, onChange, text }: {
  label: string; value: number; min?: number; max?: number; step?: number; onChange: (n: number) => void; text?: string
}) {
  return (
    <input type="range" className="range" aria-label={label} aria-valuetext={text} min={min} max={max} step={step} value={value}
      style={vars({ '--v': `${((value - min) / (max - min)) * 100}%` })} onChange={(e) => onChange(Number(e.target.value))} />
  )
}

export function Segmented<T extends string | number>({ label, options, value, onChange, tip, keys }: {
  label: string; options: { value: T; label: string; color?: string; tip?: string; keys?: string }[]; value: T; onChange: (v: T) => void
  /** Keys that switch between the options. An option can have its own keys instead. */
  tip?: string; keys?: string
}) {
  const name = useId()
  return (
    <fieldset className="segmented" data-tip={tip && tipText(tip, keys)} aria-keyshortcuts={keys && ariaKeys(keys)}>
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label key={o.value} data-tip={o.tip && tipText(o.tip, o.keys)}><input type="radio" name={name} aria-keyshortcuts={o.keys && ariaKeys(o.keys)} checked={o.value === value} onChange={() => onChange(o.value)} /><span>{o.color && <i className="family-dot" style={{ background: o.color }} />}{o.label}</span><KeyHint keys={o.keys} /></label>
      ))}
      <KeyHint keys={keys} />
    </fieldset>
  )
}

export function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (b: boolean) => void }) {
  return (
    <label className="switch-row">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

/* ---------- Menu ---------- */

export type MenuItem = { label: string; icon?: LucideIcon; onSelect: () => void; danger?: boolean; disabled?: boolean } | 'line'

export function Menu({ label, className = 'icon-btn', items, children, tip }: { label: string; className?: string; items: MenuItem[]; children: ReactNode; tip?: boolean }) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const byKeyboard = useRef(false)

  const close = () => { setOpen(false); if (byKeyboard.current) button.current?.focus() }
  const move = (dir: number, from?: 'start' | 'end') => {
    const all = [...(list.current?.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)') ?? [])]
    const at = all.indexOf(document.activeElement as HTMLElement)
    all[from === 'start' ? 0 : from === 'end' ? all.length - 1 : (at + dir + all.length) % all.length]?.focus()
  }

  useLayoutEffect(() => {
    if (!open || !list.current || !button.current) return
    const b = button.current.getBoundingClientRect(), m = list.current
    const below = b.bottom + 6 + m.offsetHeight < innerHeight
    m.style.top = `${Math.max(8, below ? b.bottom + 6 : b.top - 6 - m.offsetHeight)}px`
    m.style.left = `${Math.max(8, Math.min(b.left, innerWidth - m.offsetWidth - 8))}px`
    move(0, 'start')
  }, [open])

  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (!list.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    window.addEventListener('resize', close)
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('resize', close) }
  }, [open])

  return (
    <>
      <button ref={button} type="button" className={className} aria-label={label} aria-haspopup="menu" aria-expanded={open} data-tip={tip && !open ? label : undefined}
        onClick={(e) => { byKeyboard.current = e.detail === 0; setOpen(!open) }}>{children}</button>
      {open && createPortal(
        <div ref={list} role="menu" aria-label={label} className="menu" onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape') { e.preventDefault(); close() }
          else if (e.key === 'Tab') setOpen(false)
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1) }
          else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); move(0, e.key === 'Home' ? 'start' : 'end') }
        }}>
          {items.map((it, i) => it === 'line' ? <hr key={i} /> : (
            <button key={i} type="button" role="menuitem" tabIndex={-1} disabled={it.disabled} className={it.danger ? 'danger' : undefined} onClick={() => { close(); it.onSelect() }}>
              {it.icon && <it.icon size={16} aria-hidden />}<span>{it.label}</span>
            </button>
          ))}
        </div>, document.body)}
    </>
  )
}

/* ---------- Dialog ---------- */

export function Dialog({ title, onClose, children, footer, className = '', style }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; className?: string; style?: CSSProperties
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    /* Start on the title, unless the dialog opens straight into a text field. */
    if (!d.querySelector('input:not([type]):focus')) heading.current!.focus()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} className={`dialog ${className}`} style={style} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onPointerDown={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="dialog-box">
        <header><h2 id={id} ref={heading} tabIndex={-1}>{title}</h2><IconButton icon={X} label="Close" onClick={onClose} /></header>
        <div className="dialog-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  )
}

/* ---------- Pattern preview ---------- */

/**
 * A picture of the notes in one or more layers. Only the pitches in use get a row, so
 * a sparse pattern still fills the frame. Drums sit underneath.
 */
export function Pattern({ layers, bars, maxRow = 7 }: { layers: Layer[]; bars: number; maxRow?: number }) {
  const steps = bars * STEPS_PER_BAR
  const events = musicalEvents({ layers, bars })
  const colors = new Map(layers.map((l) => [l.id, l.color]))
  const notes = [...new Set(events.flatMap((e) => e.kind === 'note' ? [e.pitch] : []))].sort((a, b) => b - a)
  const hits = new Set(events.flatMap((e) => e.kind === 'hit' ? [`${e.layerId}:${e.hit}`] : []))
  const drums = layers.flatMap((l) => instrumentOf(l.instrument).hits?.map((_, i) => `${l.id}:${i}`) ?? [])
    .filter((key) => hits.has(key)).reverse()
  const gap = notes.length && drums.length ? 1 : 0
  const total = Math.max(1, notes.length + gap + drums.length)
  return (
    <div className="pattern" aria-hidden="true">
      <div className="pattern-rows" style={{ maxHeight: total * maxRow }}>
        {events.map((e) => {
          const pitch = e.kind === 'hit' ? e.hit : e.pitch
          const row = e.kind === 'hit' ? notes.length + gap + drums.indexOf(`${e.layerId}:${e.hit}`) : notes.indexOf(e.pitch)
          return <i key={`${e.layerId}:${pitch}:${e.start}`} data-s={e.start} data-n={`${pitch}:${e.start}`} style={{ background: colors.get(e.layerId), left: `${(e.start / steps) * 100}%`, width: `${(e.duration / steps) * 100}%`, top: `${(row / total) * 100}%`, height: `${100 / total}%` }} />
        })}
      </div>
    </div>
  )
}
