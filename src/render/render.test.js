import { describe, expect, it, vi } from 'vitest'
import { MODES } from '../sim/modes.js'
import { Simulator } from '../sim/simulator.js'
import { niceCeil, SCOPES, WINDOW, windowStart } from './scope.js'
import { StageView } from './stage.js'

const plain = () => {
  const calls = { fillText: [], lineTo: [] }
  const gradient = { addColorStop() {} }
  const ctx = new Proxy({}, {
    get: (t, k) => {
      if (k in t) return t[k]
      if (k === 'measureText') return (s) => ({ width: s.length * 7 })
      if (String(k).startsWith('create')) return () => gradient
      return (...a) => calls[k]?.push(a)
    },
    set: (t, k, v) => ((t[k] = v), true),
  })
  return { canvas: { getContext: () => ctx, style: {}, width: 0, height: 0 }, calls }
}
const stage = (w = 900, h = 420, mode = 'lqr', ticks = 1) => {
  const { canvas, calls } = plain()
  const view = new StageView(canvas)
  view.resize(w, h)
  const sim = new Simulator(mode)
  for (let i = 0; i < ticks; i++) sim.tick()
  const draw = (extra = {}) => view.draw({ frame: sim.frame, history: sim.history, end: sim.history.length - 1, mix: 1, mode, plant: sim.plant, target: sim.target, dt: 1 / 60, reduced: false, paused: false, ...extra })
  draw()
  return { view, sim, draw, calls }
}

describe('scopes', () => {
  it('share one time window that starts scrolling after eight seconds', () => {
    expect(windowStart(3)).toBe(0)
    expect(windowStart(WINDOW + 5)).toBe(5)
  })
  it('round axis limits up to readable numbers', () => {
    for (const v of [0.3, 1, 7.2, 14, 31, 99, 480]) {
      expect(niceCeil(v)).toBeGreaterThanOrEqual(v)
      expect(niceCeil(v)).toBeLessThanOrEqual(v * 2.5)
    }
  })
  it('exist for every live mode', () => {
    for (const m of MODES.filter((x) => x.id !== 'learn')) expect(SCOPES[m.id].length).toBeGreaterThanOrEqual(3)
  })
})

describe('stage', () => {
  it('maps screen to world and back', () => {
    const { view } = stage()
    const w = view.toWorld(view.sx(0.7), view.pivotY)
    expect(w.x).toBeCloseTo(0.7, 9)
    expect(w.y).toBeCloseTo(0, 9)
  })

  it('finds the bob and the target under the pointer, with a bigger reach for touch', () => {
    const { view } = stage()
    expect(view.hit(view.bobX, view.bobY)).toBe('bob')
    expect(view.hit(view.bobX + 34, view.bobY, false)).toBeNull()
    expect(view.hit(view.bobX + 34, view.bobY, true)).toBe('bob')
    expect(view.hit(view.sx(0), view.targetY())).toBe('target')
    expect(view.hit(5, 60)).toBeNull()
  })

  it.each([[900, 420], [390, 320], [320, 190], [1100, 700], [520, 1200]])('fits the machine and the target label at %ix%i', (w, h) => {
    const { view } = stage(w, h)
    expect(view.bobY - view.bobR).toBeGreaterThan(20)
    expect(view.railY).toBeLessThan(h)
    expect(view.targetY()).toBeLessThanOrEqual(h - 14)
  })

  it('keeps the wheels small and the pendulum tall', () => {
    const { view } = stage()
    expect(view.pivotY - view.bobY).toBeGreaterThan(420 * 0.5)
    expect(view.bobR).toBeLessThan(24)
  })

  it('keeps a running cart in view, so the rail scrolls instead', () => {
    const { view, sim, draw } = stage(600, 400)
    for (let i = 1; i <= 240; i++) {
      const x = (i / 60) * 4
      sim.frame = { ...sim.frame, s: [x, 4, 0, 0], prev: [x, 4, 0, 0] }
      draw()
      expect(Math.abs(view.sx(x) - 300)).toBeLessThan(600 * 0.3)
    }
    expect(view.cam).toBeGreaterThan(10)
  })

  it('makes room for the full circle when the pole has fallen', () => {
    const { view, sim, draw } = stage(500, 1100)
    sim.frame = { ...sim.frame, s: [0, 0, Math.PI, 0], prev: [0, 0, Math.PI, 0] }
    for (let i = 0; i < 200; i++) draw()
    expect(view.bobY + view.bobR).toBeLessThan(1100)
    expect(view.pivotY - 1.5 * view.s).toBeGreaterThan(30)
    expect(view.pivotY).toBeGreaterThan(1100 * 0.4)
  })

  it.each(MODES.filter((m) => m.id !== 'learn').map((m) => m.id))('draws %s with finite coordinates', (mode) => {
    const { calls } = stage(900, 420, mode, 40)
    expect(calls.lineTo.length).toBeGreaterThan(20)
    for (const a of calls.lineTo) expect(a.every(Number.isFinite)).toBe(true)
  })

  it('survives a canvas with no 2D context', () => {
    const view = new StageView({ getContext: vi.fn(() => null), style: {} })
    view.resize(300, 200)
    const sim = new Simulator('lqr')
    expect(() => view.draw({ frame: sim.frame, history: sim.history, end: 0, mix: 1, mode: 'lqr', plant: sim.plant, target: 0, dt: 0 })).not.toThrow()
  })
})
