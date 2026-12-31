import { describe, expect, it } from 'vitest'
import { autotune, combinations, GRIDS, trial } from './autotune'
import { defaults, MODES } from './modes'
import { NOMINAL, wrapAngle } from './physics'
import { HISTORY, Simulator } from './simulator'

const automatic = MODES.map((m) => m.id).filter((id) => id !== 'manual' && id !== 'learn')
const noisy = (id) => id === 'kf' || id === 'pf'
const advance = (sim, seconds, each) => {
  for (let i = 0; i < seconds * 60; i++) {
    sim.tick()
    each?.(sim.frame)
  }
  return sim.frame
}
const rms = (sim, k, seconds = 3) => {
  const h = sim.history.slice(-seconds * 60)
  return Math.sqrt(h.reduce((s, f) => s + (k === 2 ? wrapAngle(f.s[2]) : f.s[k]) ** 2, 0) / h.length)
}

describe.each(automatic)('%s with default gains', (id) => {
  it('stabilises from the default lean and comes home, unaided', () => {
    for (const seed of noisy(id) ? [1, 2, 3, 4] : [1]) {
      const sim = new Simulator(id, { seed, assist: false })
      let peak = 0
      advance(sim, 12, (f) => (peak = Math.max(peak, Math.abs(f.s[2]))))
      expect(peak).toBeLessThan(0.35)
      expect(rms(sim, 2)).toBeLessThan(noisy(id) ? 0.07 : 0.01)
      expect(rms(sim, 0)).toBeLessThan(noisy(id) ? 1.2 : 0.15)
    }
  })

  it('survives a tap from either side', () => {
    for (const dir of [1, -1]) {
      const sim = new Simulator(id, { assist: false })
      advance(sim, 4)
      sim.setPush(dir)
      advance(sim, 0.05)
      sim.setPush(0)
      let peak = 0
      advance(sim, 8, (f) => (peak = Math.max(peak, Math.abs(f.s[2]))))
      expect(peak).toBeLessThan(1)
      expect(rms(sim, 2)).toBeLessThan(0.08)
    }
  })

  it('follows a new cart target', () => {
    const sim = new Simulator(id, { assist: false })
    advance(sim, 3)
    sim.target = -2
    advance(sim, 12)
    const mean = sim.history.slice(-240).reduce((s, f) => s + f.s[0], 0) / 240
    expect(Math.abs(mean + 2)).toBeLessThan(noisy(id) ? 0.7 : 0.25)
  })

  it('swings back up from hanging with the helper on', () => {
    const sim = new Simulator(id)
    sim.reset(Math.PI)
    advance(sim, 25)
    expect(sim.frame.phase).toBe('control')
    expect(rms(sim, 2, 2)).toBeLessThan(0.12)
  })
})

describe('simulator', () => {
  it('is deterministic for a given seed', () => {
    const run = () => advance(new Simulator('pf', { seed: 5 }), 3).s
    expect(run()).toEqual(run())
  })

  it('falls without control, so the controllers are doing the work', () => {
    const sim = new Simulator('manual')
    advance(sim, 3)
    expect(sim.frame.upright).toBeLessThan(3)
    expect(Math.abs(wrapAngle(sim.frame.s[2]))).toBeGreaterThan(1)
  })

  it('steps back to an identical past and replays the same future', () => {
    const sim = new Simulator('bb')
    advance(sim, 1)
    const then = sim.frame
    advance(sim, 0.5)
    const future = sim.frame.s
    sim.stepBack(30)
    expect(sim.frame).toBe(then)
    advance(sim, 0.5)
    expect(sim.frame.s).toEqual(future)
    sim.stepBack(10000)
    expect(sim.frame.t).toBe(0)
  })

  it('bounds its history', () => {
    const sim = new Simulator('lqr')
    advance(sim, 20)
    expect(sim.history).toHaveLength(HISTORY)
  })

  it('completes the minimum shove for a quick tap, and caps a long one', () => {
    const impulse = (ticks) => {
      const sim = new Simulator('lqr')
      sim.setPush(1)
      let sum = 0
      for (let i = 0; i < 120; i++) {
        if (i === ticks) sim.setPush(0)
        sum += sim.tick().d
      }
      return sum / 60
    }
    expect(impulse(1)).toBeGreaterThan(3)
    expect(impulse(1)).toBeCloseTo(impulse(3), 6)
    expect(impulse(100)).toBeLessThan(16)
  })

  it('lets a finger drag the bob and still recovers', () => {
    const sim = new Simulator('lqr')
    advance(sim, 3)
    const upright = sim.frame.s[0]
    sim.grab = { x: upright + 0.6, y: 1.3 }
    let peak = 0
    advance(sim, 0.3, (f) => (peak = Math.max(peak, Math.abs(f.s[2]))))
    expect(peak).toBeGreaterThan(0.08)
    sim.grab = null
    advance(sim, 12)
    expect(Math.abs(wrapAngle(sim.frame.s[2]))).toBeLessThan(0.02)
  })

  it('MRAC learns: the same shove tips the pole less after practice, but not with learning off', () => {
    const peaks = (gamma) => {
      const sim = new Simulator('mrac', { params: { ...defaults('mrac'), gamma } })
      return [0, 1, 2, 3, 4].map((k) => {
        let peak = 0
        sim.setPush(k % 2 ? -1 : 1)
        advance(sim, 7, (f) => (peak = Math.max(peak, Math.abs(f.s[2]))))
        return peak
      })
    }
    const on = peaks(15)
    const off = peaks(0)
    expect(on[4]).toBeLessThan(on[0] * 0.6)
    expect(off[4]).toBeGreaterThan(off[0] * 0.85)
  })
})

describe('auto-tune', () => {
  it('searches exactly the grid it reports and never returns a worse setting', () => {
    for (const id of ['pid', 'lqr', 'bb', 'fz', 'di', 'mrac']) {
      let last
      for (last of autotune(id, defaults(id), NOMINAL));
      expect(last.total).toBe(combinations(GRIDS[id]).length + 1)
      expect(last.best.score).toBeLessThan(last.start)
      expect(trial(id, last.best.params, NOMINAL).score).toBeCloseTo(last.best.score, 10)
    }
  })

  it('leaves the sensor noise alone: that is the world, not a tuning knob', () => {
    expect(GRIDS.kf).not.toHaveProperty('sn')
    expect(GRIDS.pf).not.toHaveProperty('sn')
  })
})
