import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from 'react'
import { createPortal } from 'react-dom'
import { FolderOpen, Minus, Plus, X, type LucideIcon } from 'lucide-react'
import { instrumentOf, STEPS_PER_BAR, type Layer } from '../model'
import { musicalEvents } from '../notes'
import { useApp } from '../app-state'
import { readProjectFile } from '../project-file'
import { ariaKeys, compact, readable } from '../shortcuts'

export const vars = (v: Record<string, string | number>) => v as CSSProperties

export const Mark = ({ size = 26 }: { size?: number }) => (
  <img
    className="in-data-brand:block in-data-welcome:max-md:size-12"
    src="/favicon.svg"
    width={size}
    height={size}
    alt=""
    draggable={false}
  />
)

/* ---------- Buttons ---------- */

/** A tooltip that ends with the shortcut, if there is one. */
export const tipText = (tip: string, keys?: string) => (keys ? `${tip}  ${readable(keys)}` : tip)

export function Keycap({ children, hint = false }: { children: string; hint?: boolean }) {
  return (
    <kbd
      data-key-hint={hint ? '' : undefined}
      data-ui={hint ? 'key-hint' : undefined}
      className="inset-ring inset-ring-input data-key-hint:pointer-coarse:hidden in-data-pads:pointer-coarse:hidden in-data-keyboard:pointer-coarse:hidden group-data-black:bg-foreground group-data-black:text-background group-data-down:translate-y-0.5 inline-block min-w-6 rounded-sm bg-background px-2 py-0.5 text-center font-sans text-xs leading-snug font-medium text-foreground in-data-pads:absolute in-data-pads:top-2.5 in-data-pads:left-2.5 data-key-hint:pointer-events-none data-key-hint:absolute data-key-hint:-right-1.5 data-key-hint:-bottom-1.5 data-key-hint:z-1 data-key-hint:origin-bottom-right data-key-hint:scale-72 data-key-hint:whitespace-nowrap max-md:in-data-pads:static"
      aria-hidden={hint || undefined}
    >
      {children}
    </kbd>
  )
}

/** A tiny keycap over the corner of a control. Its parent needs a position. */
export function KeyHint({ keys }: { keys?: string }) {
  const { settings } = useApp()
  return keys && settings.shortcutHints ? <Keycap hint>{compact(keys)}</Keycap> : null
}

/** A button with a tooltip. Given shortcut keys, it teaches them in the tooltip and a keycap. */
export function TipButton({
  tip,
  keys,
  children,
  className = '',
  ...props
}: Omit<ComponentProps<'button'>, 'type'> & { tip: string; keys?: string }) {
  return (
    <button
      className={`relative cursor-pointer border-0 bg-background/0 p-0 select-none disabled:cursor-default disabled:opacity-40 aria-pressed:hover:inset-ring-2 aria-pressed:hover:inset-ring-input in-data-mix:group-data-narrow:last:hidden ${className}`}
      type="button"
      {...props}
      data-tip={tipText(tip, keys)}
      aria-keyshortcuts={keys && ariaKeys(keys)}
    >
      {children}
      <KeyHint keys={keys} />
    </button>
  )
}

export function IconButton({
  icon: Icon,
  label,
  keys,
  pressed,
  onClick,
  disabled,
  size = 18,
}: {
  icon: LucideIcon
  label: string
  keys?: string
  pressed?: boolean
  onClick: () => void
  disabled?: boolean
  size?: number
}) {
  return (
    <TipButton
      className="in-data-row-tools:group-data-narrow:first:hidden inline-grid size-9 flex-none place-items-center rounded-lg text-muted-foreground hover:enabled:not-aria-pressed:bg-accent hover:enabled:not-aria-pressed:text-accent-foreground in-data-octave:size-8 in-data-row-tools:size-8 aria-expanded:bg-accent aria-expanded:text-accent-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"
      tip={label}
      keys={keys}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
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

  return (
    <>
      <button
        type="button"
        className="in-data-welcome:h-11 in-data-welcome:inset-ring-foreground inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-background px-4 py-0 font-medium whitespace-nowrap text-foreground inset-ring inset-ring-input select-none hover:enabled:bg-accent disabled:cursor-default disabled:opacity-40"
        disabled={reading}
        onClick={() => input.current?.click()}
      >
        <FolderOpen size={17} aria-hidden />
        <span>{reading ? 'Opening…' : 'Import from file'}</span>
      </button>
      <input
        className="select-text"
        hidden
        type="file"
        accept=".json,application/json"
        ref={input}
        onChange={(e) => void open(e.currentTarget)}
      />
    </>
  )
}

export function Stepper({
  label,
  unit,
  value,
  min,
  max,
  onChange,
  keys,
  ref,
}: {
  label: string
  unit: string
  value: number
  min: number
  max: number
  onChange: (n: number) => void
  keys?: { lower: string; raise: string; edit?: string }
  ref?: Ref<HTMLInputElement>
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const id = useId(),
    name = label.toLowerCase()
  const set = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n) || min)))
  const commit = () => {
    if (draft !== null) set(Number(draft))
    setDraft(null)
  }
  return (
    <div className="flex h-11 items-center rounded-lg px-1 py-0 inset-ring inset-ring-input transition-shadow duration-120 focus-within:inset-ring-2 focus-within:inset-ring-ring max-md:px-0.5 max-md:py-0">
      <TipButton
        className="grid h-9 w-7 place-items-center rounded-md text-muted-foreground hover:enabled:bg-accent hover:enabled:text-accent-foreground max-md:w-6"
        tip={`Lower ${name}`}
        keys={keys?.lower}
        aria-label={`Lower ${name}`}
        disabled={value <= min}
        onClick={() => set(value - 1)}
      >
        <Minus size={14} aria-hidden />
      </TipButton>
      <label
        className="relative grid h-full min-w-16 cursor-text content-center justify-items-center gap-px leading-tight max-md:min-w-16"
        htmlFor={id}
        data-tip={keys?.edit && tipText(`Type a ${name}`, keys.edit)}
      >
        <span className="first:text-xs first:text-muted-foreground">{label}</span>
        <span className="flex items-baseline gap-1 text-xs whitespace-nowrap text-muted-foreground first:text-xs first:text-muted-foreground max-md:gap-1">
          <input
            className="border-0 bg-background/0 p-0 text-center text-base leading-tight font-semibold text-foreground tabular-nums caret-ring outline-none select-text selection:bg-ring/20 selection:text-foreground"
            id={id}
            ref={ref}
            aria-keyshortcuts={keys?.edit && ariaKeys(keys.edit)}
            inputMode="numeric"
            value={draft ?? value}
            style={{ width: Math.max(1, String(draft ?? value).length) + 'ch' }}
            onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
            onFocus={(e) => e.target.select()}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') {
                e.stopPropagation()
                e.currentTarget.value = String(value)
                setDraft(null)
                requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur())
              }
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault()
                setDraft(null)
                set(value + (e.key === 'ArrowUp' ? 1 : -1))
              }
            }}
          />
          <span>{unit}</span>
        </span>
        <KeyHint keys={keys?.edit} />
      </label>
      <TipButton
        className="grid h-9 w-7 place-items-center rounded-md text-muted-foreground hover:enabled:bg-accent hover:enabled:text-accent-foreground max-md:w-6"
        tip={`Raise ${name}`}
        keys={keys?.raise}
        aria-label={`Raise ${name}`}
        disabled={value >= max}
        onClick={() => set(value + 1)}
      >
        <Plus size={14} aria-hidden />
      </TipButton>
    </div>
  )
}

export function Range({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  text,
}: {
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  onChange: (n: number) => void
  text?: string
}) {
  return (
    <input
      type="range"
      className="m-0 min-w-0 h-5 w-full cursor-pointer select-text in-data-footer:max-md:hidden in-data-vol:block in-data-zoom:w-24 max-xl:in-data-toolbar:in-data-zoom:hidden"
      aria-label={label}
      aria-valuetext={text}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ accentColor: 'var(--c, var(--color-foreground))' }}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  )
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  tip,
  keys,
}: {
  label: string
  options: { value: T; label: string; color?: string; tip?: string; keys?: string }[]
  value: T
  onChange: (v: T) => void
  /** Keys that switch between the options. An option can have its own keys instead. */
  tip?: string
  keys?: string
}) {
  const name = useId()
  return (
    <fieldset
      data-ui="segmented"
      className="relative m-0 inline-flex min-w-0 list-none rounded-lg border-0 bg-muted p-0 p-1"
      data-tip={tip && tipText(tip, keys)}
      aria-keyshortcuts={keys && ariaKeys(keys)}
    >
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label
          className="group relative cursor-pointer"
          key={o.value}
          data-tip={o.tip && tipText(o.tip, o.keys)}
        >
          <input
            className="peer absolute top-0 right-0 bottom-0 left-0 m-0 size-full cursor-pointer opacity-0 select-text"
            type="radio"
            name={name}
            aria-keyshortcuts={o.keys && ariaKeys(o.keys)}
            checked={o.value === value}
            onChange={() => onChange(o.value)}
          />
          <span className="block rounded-md px-3 py-1 font-medium whitespace-nowrap text-muted-foreground group-hover:text-foreground peer-checked:bg-background peer-checked:text-foreground peer-checked:ring-1 peer-checked:ring-input peer-focus-visible:outline-3 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-ring peer-focus-visible:outline-solid">
            {o.color && (
              <i className="mr-1.5 inline-block size-2.5 rounded-full" style={{ background: o.color }} />
            )}
            {o.label}
          </span>
          <KeyHint keys={o.keys} />
        </label>
      ))}
      <KeyHint keys={keys} />
    </fieldset>
  )
}

export function Switch({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (b: boolean) => void
}) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-5">
      <span>
        {label}
        {hint && <small className="block text-muted-foreground">{hint}</small>}
      </span>
      <input
        className="relative m-0 h-6 w-10 flex-none cursor-pointer appearance-none rounded-md bg-input transition-colors duration-150 select-text before:absolute before:top-1 before:right-auto before:bottom-1 before:left-1 before:w-5 before:rounded-sm before:bg-background before:transition-transform before:duration-150 checked:bg-foreground checked:before:translate-x-4"
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  )
}

/* ---------- Menu ---------- */

export type MenuItem =
  { label: string; icon?: LucideIcon; onSelect: () => void; danger?: boolean; disabled?: boolean } | 'line'

export function Menu({
  label,
  className = 'inline-grid size-9 flex-none place-items-center rounded-lg text-muted-foreground hover:enabled:not-aria-pressed:bg-accent hover:enabled:not-aria-pressed:text-accent-foreground aria-expanded:bg-accent aria-expanded:text-accent-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground',
  items,
  children,
  tip,
}: {
  label: string
  className?: string
  items: MenuItem[]
  children: ReactNode
  tip?: boolean
}) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const byKeyboard = useRef(false)

  const close = () => {
    setOpen(false)
    if (byKeyboard.current) button.current?.focus()
  }
  const move = (dir: number, from?: 'start' | 'end') => {
    const all = [...(list.current?.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)') ?? [])]
    const at = all.indexOf(document.activeElement as HTMLElement)
    all[
      from === 'start' ? 0 : from === 'end' ? all.length - 1 : (at + dir + all.length) % all.length
    ]?.focus()
  }

  useLayoutEffect(() => {
    if (!open || !list.current || !button.current) return
    const b = button.current.getBoundingClientRect(),
      m = list.current
    const below = b.bottom + 6 + m.offsetHeight < innerHeight
    m.style.top = `${Math.max(8, below ? b.bottom + 6 : b.top - 6 - m.offsetHeight)}px`
    m.style.left = `${Math.max(8, Math.min(b.left, innerWidth - m.offsetWidth - 8))}px`
    move(0, 'start')
  }, [open])

  useEffect(() => {
    if (!open) return
    const away = (e: Event) => {
      if (!list.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node))
        setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', away)
      window.removeEventListener('resize', close)
    }
  }, [open])

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`relative cursor-pointer border-0 bg-background/0 p-0 select-none disabled:cursor-default disabled:opacity-40 ${className}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-tip={tip && !open ? label : undefined}
        onClick={(e) => {
          byKeyboard.current = e.detail === 0
          setOpen(!open)
        }}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <div
            ref={list}
            role="menu"
            aria-label={label}
            style={{ maxHeight: 'calc(100dvh - 1rem)' }}
            className="fixed z-100 max-h-screen min-w-52 text-sm text-foreground **:box-border overflow-auto rounded-xl bg-background p-1.5 shadow-lg ring-1 ring-border"
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') {
                e.preventDefault()
                close()
              } else if (e.key === 'Tab') setOpen(false)
              else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                move(e.key === 'ArrowDown' ? 1 : -1)
              } else if (e.key === 'Home' || e.key === 'End') {
                e.preventDefault()
                move(0, e.key === 'Home' ? 'start' : 'end')
              }
            }}
          >
            {items.map((it, i) =>
              it === 'line' ? (
                <hr className="mx-2.5 my-1.5 h-px border-0 bg-border" key={i} />
              ) : (
                <button
                  key={i}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  disabled={it.disabled}
                  data-danger={it.danger ? '' : undefined}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-background/0 px-2.5 py-2 text-left text-foreground select-none focus-visible:bg-accent focus-visible:outline-none hover:enabled:bg-accent hover:enabled:outline-none disabled:cursor-default disabled:opacity-40 data-danger:text-destructive"
                  onClick={() => {
                    close()
                    it.onSelect()
                  }}
                >
                  {it.icon && <it.icon size={16} aria-hidden />}
                  <span>{it.label}</span>
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </>
  )
}

/* ---------- Dialog ---------- */

export function Dialog({
  title,
  onClose,
  children,
  footer,
  className = '',
  size: part,
  style,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  className?: string
  size?: 'wide' | 'side'
  style?: CSSProperties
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
    <dialog
      ref={ref}
      data-wide={part === 'wide' ? '' : undefined}
      data-side={part === 'side' ? '' : undefined}
      data-default={!className && part !== 'wide' ? '' : undefined}
      className={`m-auto data-default:w-lg data-wide:w-3xl data-side:h-11/12 data-side:backdrop:bg-overlay/10 text-foreground max-h-11/12 max-w-11/12 overflow-hidden rounded-2xl border-0 bg-background p-0 shadow-lg backdrop:bg-overlay/30 open:flex ${className}`}
      style={style}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="flex min-h-0 w-full flex-col">
        <header className="flex items-center justify-between pt-5 pr-4 pb-2.5 pl-6">
          <h2
            className="m-0 min-w-0 text-2xl font-semibold focus:outline-none"
            id={id}
            ref={heading}
            tabIndex={-1}
          >
            {title}
          </h2>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </header>
        <div className="flex-1 overflow-auto px-6 pt-1.5 pb-6">{children}</div>
        {footer && (
          <footer className="flex items-center justify-end gap-2.5 border-0 border-t border-solid border-border px-6 py-3.5">
            {footer}
          </footer>
        )}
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
  const notes = [...new Set(events.flatMap((e) => (e.kind === 'note' ? [e.pitch] : [])))].sort(
    (a, b) => b - a,
  )
  const hits = new Set(events.flatMap((e) => (e.kind === 'hit' ? [`${e.layerId}:${e.hit}`] : [])))
  const drums = layers
    .flatMap((l) => instrumentOf(l.instrument).hits?.map((_, i) => `${l.id}:${i}`) ?? [])
    .filter((key) => hits.has(key))
    .reverse()
  const gap = notes.length && drums.length ? 1 : 0
  const total = Math.max(1, notes.length + gap + drums.length)
  return (
    <div
      className="pointer-events-none relative flex size-full items-center in-data-silent:in-data-strip:opacity-25 in-data-silent:in-data-strip:saturate-60"
      aria-hidden="true"
    >
      <div data-ui="pattern-rows" className="relative size-full" style={{ maxHeight: total * maxRow }}>
        {events.map((e) => {
          const pitch = e.kind === 'hit' ? e.hit : e.pitch
          const row =
            e.kind === 'hit'
              ? notes.length + gap + drums.indexOf(`${e.layerId}:${e.hit}`)
              : notes.indexOf(e.pitch)
          return (
            <i
              className="absolute rounded-xs border-t-0 border-r border-b border-l-0 border-solid border-background/0 bg-clip-content!"
              key={`${e.layerId}:${pitch}:${e.start}`}
              data-s={e.start}
              data-n={`${pitch}:${e.start}`}
              style={{
                background: colors.get(e.layerId),
                left: `${(e.start / steps) * 100}%`,
                width: `${(e.duration / steps) * 100}%`,
                top: `${(row / total) * 100}%`,
                height: `${100 / total}%`,
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
