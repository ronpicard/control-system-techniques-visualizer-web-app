import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

export const useEngine = (engine) => useSyncExternalStore(engine.subscribe, engine.snapshot, engine.snapshot)

export function useMedia(query) {
  const [on, set] = useState(() => window.matchMedia?.(query).matches ?? false)
  useEffect(() => {
    const m = window.matchMedia?.(query)
    if (!m) return undefined
    const f = () => set(m.matches)
    f()
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [query])
  return on
}

/** Tracks an element's CSS size without reading layout inside the frame loop. */
export function useSize(ref, onSize) {
  const cb = useRef(onSize)
  cb.current = onSize
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([e]) => cb.current(e.contentRect.width, e.contentRect.height))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
}
