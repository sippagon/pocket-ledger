import { useEffect, useEffectEvent } from 'react'

/**
 * Page keyboard shortcuts (§9.4 Global), keyed by KeyboardEvent.key. Ignored while typing, with a modifier held, or
 * while a dialog or menu is open.
 */
export function useShortcuts(keys: Record<string, () => void>) {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const target = e.target as HTMLElement
    if (e.ctrlKey || e.metaKey || e.altKey || target.closest('input, textarea, select, [contenteditable]')) return
    if (document.querySelector('[role=dialog], [role=alertdialog], [role=menu]')) return
    const action = keys[e.key]
    if (action) {
      e.preventDefault()
      action()
    }
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])
}
