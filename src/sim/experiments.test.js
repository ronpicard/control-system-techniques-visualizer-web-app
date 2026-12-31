import { describe, expect, it } from 'vitest'
import { fuse, race, run, shovePeaks } from './experiments.js'
import { MODES } from './modes.js'

describe('scripted experiments behind the lessons', () => {
  const drivers = MODES.map((m) => m.id).filter((id) => id !== 'manual' && id !== 'learn')

  it.each(drivers)('%s survives the shared race', (mode) => {
    const r = race(mode)
    expect(r.fell).toBe(false)
    expect(r.peak).toBeLessThan(45)
    expect(r.effort).toBeGreaterThan(0)
  })

  it('stops the trace when the pole falls', () => {
    const trace = run('manual', { seconds: 10 })
    expect(trace.length).toBeLessThan(600)
    expect(Math.abs(trace.at(-1).th)).toBeGreaterThan(85)
  })

  it('MRAC leans less after each shove while it learns', () => {
    const learning = shovePeaks('mrac', 5)
    const frozen = shovePeaks('mrac', 5, { params: { gamma: 0 } })
    expect(learning[4]).toBeLessThan(learning[0] * 0.6)
    expect(learning[4]).toBeLessThan(frozen[4])
  })

  it('fuses two bell curves by inverse variance', () => {
    const { mean, sigma } = fuse(-1, 0.7, 1, 1.1)
    const w1 = 1 / 0.49
    const w2 = 1 / 1.21
    expect(mean).toBeCloseTo((-w1 + w2) / (w1 + w2), 10)
    expect(sigma).toBeCloseTo(Math.sqrt(1 / (w1 + w2)), 10)
    expect(sigma).toBeLessThan(0.7)
  })
})
