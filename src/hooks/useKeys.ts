import { useEffect, useEffectEvent } from 'react'
import type { Layer } from '../model'
import { matches, repeats, type ShortcutId } from '../shortcuts'

/** Typing, menus and open dialogs keep their keys to themselves. */
export function elsewhere(e: KeyboardEvent) {
  const t = e.target as HTMLElement
  return e.isComposing || t.isContentEditable || e.defaultPrevented || !!t.closest('dialog, [role=menu]') || t.matches('input:not([type=range]):not([type=radio]):not([type=checkbox]), select, textarea')
}

type Action = (() => void) | undefined

/**
 * Window keys for one view. Typing, menus and open dialogs are left alone. With an open layer,
 * letters that play notes only count as shortcuts while Shift is held.
 */
export function useKeys(live: boolean, handler: (is: (id: ShortcutId) => boolean, e: KeyboardEvent, target: HTMLElement) => Action, layer?: Layer) {
  const handleKey = useEffectEvent((e: KeyboardEvent) => handler((id) => matches(id, e, layer), e, e.target as HTMLElement))
  useEffect(() => {
    if (!live) return
    const on = (e: KeyboardEvent) => {
      if (elsewhere(e)) return
      const run = handleKey(e)
      if (run) { e.preventDefault(); run() }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [live])
}

/** One action per shortcut. Leave an action undefined while it can’t be used. */
export function useShortcuts(live: boolean, actions: (target: HTMLElement) => Partial<Record<ShortcutId, Action>>, layer?: Layer) {
  useKeys(live, (is, e, target) => {
    const all = actions(target)
    const id = (Object.keys(all) as ShortcutId[]).find((id) => all[id] && is(id))
    if (!id) return
    return e.repeat && !repeats(id) ? () => {} : all[id]
  }, layer)
}
