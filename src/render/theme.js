/** One meaning per colour, everywhere: stage, scopes, plots and lessons. */
export const C = {
  ground: '#08090b', panel: '#0c0d10', line: '#23262d', grid: '#1b1e24', gridStrong: '#30343d',
  text: '#f3f4f7', body: '#bec1cc', muted: '#8b90a0',
  truth: '#f3f4f7', // what is really happening
  motor: '#ffb347', // force and effort (the accent)
  estimate: '#4fd1c5', // what a filter or a plan believes
  target: '#7cb7ff', // where we want to be
  shove: '#ff7a6b', // disturbance, error, instability
  measured: '#8b90a0',
}
export const SANS = 'Inter, system-ui, sans-serif'
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'
export const alpha = (hex, a) => {
  const n = Number.parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`
}
/** Sizes a canvas to its CSS box at device resolution (capped at 2) and returns a CSS-pixel context. */
export function fit(canvas, w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const bw = Math.max(1, Math.round(w * dpr))
  const bh = Math.max(1, Math.round(h * dpr))
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw
    canvas.height = bh
  }
  const c = canvas.getContext('2d')
  c?.setTransform(dpr, 0, 0, dpr, 0, 0)
  return c
}
export function niceStep(range, count) {
  const raw = range / count
  const p = 10 ** Math.floor(Math.log10(raw))
  const n = raw / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}
