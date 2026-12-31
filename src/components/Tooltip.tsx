import { useEffect, useRef } from 'react'

// The top layer keeps tips visible inside scrolling toolbars and modal dialogs.
export function Tooltip() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const tip = ref.current!
    let timer: number | undefined
    let owner: HTMLElement | null = null
    function hide() {
      clearTimeout(timer)
      owner = null
      if (tip.matches(':popover-open')) tip.hidePopover()
    }
    function show(event: Event) {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null
      if (!target || owner === target || (event.type === 'focusin' && !target.matches(':focus-visible')))
        return
      hide()
      owner = target
      timer = window.setTimeout(() => {
        if (!target.isConnected || !target.dataset.tip) return
        tip.textContent = target.dataset.tip
        tip.showPopover()
        const box = target.getBoundingClientRect()
        tip.style.left =
          Math.max(
            4,
            Math.min(innerWidth - tip.offsetWidth - 4, box.left + (box.width - tip.offsetWidth) / 2),
          ) + 'px'
        tip.style.top =
          (box.bottom + 8 + tip.offsetHeight < innerHeight
            ? box.bottom + 8
            : box.top - tip.offsetHeight - 8) + 'px'
      }, 450)
    }
    function leave(event: MouseEvent | FocusEvent) {
      if (!(event.relatedTarget instanceof Node && owner?.contains(event.relatedTarget))) hide()
    }
    document.addEventListener('pointerover', show)
    document.addEventListener('focusin', show)
    document.addEventListener('pointerout', leave)
    document.addEventListener('focusout', leave)
    document.addEventListener('pointerdown', hide)
    document.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      hide()
      document.removeEventListener('pointerover', show)
      document.removeEventListener('focusin', show)
      document.removeEventListener('pointerout', leave)
      document.removeEventListener('focusout', leave)
      document.removeEventListener('pointerdown', hide)
      document.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [])
  return (
    <div
      ref={ref}
      popover="manual"
      aria-hidden="true"
      className="pointer-events-none fixed inset-auto m-0 rounded-md border-0 bg-primary px-2.5 py-1.5 text-xs font-medium whitespace-pre text-primary-foreground"
    />
  )
}
