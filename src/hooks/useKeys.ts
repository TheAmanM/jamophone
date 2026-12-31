import { useEffect, useEffectEvent } from 'react'

/** Typing, menus and open dialogs keep their keys to themselves. */
export function elsewhere(e: KeyboardEvent) {
  const t = e.target as HTMLElement
  return e.isComposing || t.isContentEditable || e.defaultPrevented || !!t.closest('dialog, [role=menu]') || t.matches('input:not([type=range]):not([type=radio]):not([type=checkbox]), select, textarea')
}

/** Window shortcuts for one view. Typing, menus and open dialogs are left alone. */
export function useKeys(live: boolean, handler: (key: string, e: KeyboardEvent, target: HTMLElement) => (() => void) | undefined) {
  const handleKey = useEffectEvent(handler)
  useEffect(() => {
    if (!live) return
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (elsewhere(e)) return
      const mod = e.ctrlKey || e.metaKey ? 'mod+' : ''
      const run = handleKey(`${mod}${e.altKey ? 'alt+' : ''}${e.key.toLowerCase()}`, e, t)
      if (run) { e.preventDefault(); run() }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [live])
}
