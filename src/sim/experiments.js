import { defaults } from './modes.js'
import { wrapAngle } from './physics.js'
import { Simulator } from './simulator.js'

const DEG = 180 / Math.PI

/** Runs one scripted experiment and returns its trace: { t, th (deg), x, F } per tick. */
export function run(mode, { params = {}, seconds = 5, angle = 0.2, shoves = [], seed = 7, plant = {} } = {}) {
  const sim = new Simulator(mode, { seed, params: { ...defaults(mode), ...params }, assist: false })
  Object.assign(sim.plant, plant)
  sim.reset(angle)
  const out = []
  for (let i = 0; i < seconds * 60; i++) {
    for (const at of shoves) {
      if (i === Math.round(at * 60)) sim.setPush(1)
      if (i === Math.round(at * 60) + 21) sim.setPush(0)
    }
    const f = sim.tick()
    out.push({ t: f.t, th: wrapAngle(f.s[2]) * DEG, x: f.s[0], F: f.F, frame: f })
    if (Math.abs(f.s[2]) > Math.PI / 2) break
  }
  return out
}

/** The same lean and the same shove for every controller. Settled means within 2° and 0.3 m for good. */
export function race(mode) {
  const at = 4
  const trace = run(mode, { seconds: 10, shoves: [at] })
  const after = trace.filter((p) => p.t >= at)
  const fell = trace.length < 600
  const outside = after.filter((p) => Math.abs(p.th) > 2 || Math.abs(p.x) > 0.3)
  return {
    mode, fell,
    peak: Math.max(...after.map((p) => Math.abs(p.th))),
    drift: Math.max(...after.map((p) => Math.abs(p.x))),
    settle: fell ? null : outside.length ? outside[outside.length - 1].t - at : 0,
    effort: Math.sqrt(after.reduce((a, p) => a + p.F * p.F, 0) / after.length),
  }
}

/** Largest lean after each of a series of shoves, 2.5 s apart. */
export function shovePeaks(mode, n = 5, options = {}) {
  const shoves = Array.from({ length: n }, (_, i) => 2 + i * 2.5)
  const trace = run(mode, { ...options, angle: 0.02, seconds: 2 + n * 2.5, shoves })
  return shoves.map((t) => Math.max(...trace.filter((p) => p.t >= t && p.t < t + 2.5).map((p) => Math.abs(p.th))))
}

/** Product of two bell curves: how a Kalman filter fuses a prediction with a reading. */
export function fuse(m1, s1, m2, s2) {
  const k = (s1 * s1) / (s1 * s1 + s2 * s2)
  return { mean: m1 + k * (m2 - m1), sigma: Math.sqrt(1 - k) * s1, k }
}
