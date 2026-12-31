import { afterEach, describe, expect, it, vi } from 'vitest'
import { TICK } from '../sim/physics.js'
import { Engine } from './engine.js'
import { load, save } from './store.js'

const spin = (e, seconds, dt = 1 / 60) => {
  for (let t = 0; t < seconds - 1e-9; t += dt) e.advance(dt)
}
afterEach(() => {
  vi.restoreAllMocks()
  window.localStorage.clear()
})

describe('engine clock', () => {
  it('gives the same motion at 30, 60 and 120 frames a second', () => {
    const states = [30, 60, 120].map((fps) => {
      const e = new Engine('lqr')
      e.takeOver()
      while (e.sim.history.length <= 120) e.advance(1 / fps)
      return e.sim.history[120].s
    })
    expect(states[1]).toEqual(states[0])
    expect(states[2]).toEqual(states[0])
  })
  it('slows down rather than spiralling when a frame takes too long', () => {
    const e = new Engine('lqr')
    e.advance(10)
    expect(e.sim.history.length).toBeLessThanOrEqual(7)
  })
  it('honours the speed setting', () => {
    const e = new Engine('lqr')
    e.setSpeed(0.25)
    spin(e, 2)
    expect(e.sim.frame.t).toBeCloseTo(0.5, 1)
  })
})

describe('time travel', () => {
  it('steps back and forward through the same states', () => {
    const e = new Engine('pf')
    spin(e, 1)
    const at = e.sim.history.length - 1
    const then = e.sim.history[at - 3].s
    for (let i = 0; i < 3; i++) e.step(-1)
    expect(e.playing).toBe(false)
    expect(e.view(0).frame.s).toBe(then)
    for (let i = 0; i < 3; i++) e.step(1)
    expect(e.cursor).toBeNull()
    e.step(1)
    expect(e.sim.history.length).toBe(at + 2)
  })
  it('never steps before the beginning', () => {
    const e = new Engine('lqr')
    for (let i = 0; i < 5; i++) e.step(-1)
    expect(e.view(0).end).toBe(0)
  })
  it.each(['kf', 'pf', 'mpc', 'mrac'])('%s replays the same future from the past when nothing changed', (mode) => {
    const e = new Engine(mode)
    e.takeOver()
    spin(e, 2)
    const old = e.sim.history.map((f) => f.s[2])
    e.seek(60)
    e.play()
    while (e.sim.history.length < 110) e.advance(TICK)
    expect(e.sim.history.slice(0, 110).map((f) => f.s[2])).toEqual(old.slice(0, 110))
  })
  it('pushing from the past starts a new future there', () => {
    const e = new Engine('lqr')
    spin(e, 2)
    e.seek(30)
    e.push(1)
    expect(e.playing).toBe(true)
    expect(e.sim.history.length).toBe(31)
  })
})

describe('demo and scores', () => {
  it('shoves itself until a visitor takes over', () => {
    const e = new Engine('lqr')
    spin(e, 12)
    expect(e.sim.history.some((f) => f.d !== 0)).toBe(true)
    const quiet = new Engine('lqr')
    quiet.takeOver()
    spin(quiet, 12)
    expect(quiet.sim.history.every((f) => f.d === 0)).toBe(true)
  })
  it('keeps the best manual time', () => {
    const e = new Engine('manual')
    spin(e, 4)
    expect(e.best).toBeGreaterThan(0.5)
    expect(Number(load('best'))).toBeCloseTo(e.best, 1)
    expect(new Engine('manual').best).toBeCloseTo(e.best, 1)
  })
  it('works when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(load('best')).toBeNull()
    expect(() => save('best', 1)).not.toThrow()
    const e = new Engine('manual')
    expect(() => spin(e, 4)).not.toThrow()
  })
})
