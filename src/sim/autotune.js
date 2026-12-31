import { Simulator } from './simulator.js'

/**
 * Values tried for each slider. Sensor noise, particle count and candidate count
 * are deliberately absent: the first is the world, the others are budgets.
 */
export const GRIDS = {
  pid: { kp: [60, 90, 120, 160, 200], ki: [0, 10, 30, 60], kd: [10, 18, 26, 36, 50], pull: [0.4, 0.7, 1] },
  lqr: { qth: [5, 30, 100, 200, 300], qx: [2, 10, 20, 35, 50], r: [0.1, 0.5, 2, 5, 20], fmax: [100, 150, 250] },
  kf: { pn: [0.02, 0.04, 0.08, 0.15], qth: [30, 100, 200], r: [0.5, 2, 5, 15] },
  pf: { pn: [0.04, 0.08, 0.15], qth: [30, 100, 200], r: [0.5, 2, 6] },
  bb: { fmax: [40, 60, 80, 120], lambda: [2, 3, 4, 6, 9], db: [0.02, 0.06, 0.12, 0.2], pull: [0.4, 0.7, 1, 1.3] },
  mpc: { hz: [8, 16, 24], wt: [50, 100, 200], wx: [8, 15, 30], wf: [5, 20, 60] },
  fz: { fmax: [60, 100, 150, 200], tw: [0.15, 0.22, 0.3, 0.45], dw: [0.8, 1.5, 2.5, 4], pull: [0.4, 0.7, 1, 1.3] },
  di: { wn: [3, 5, 6, 8, 12], zeta: [0.6, 0.8, 1, 1.3], pull: [0.4, 0.8, 1.1, 1.4], fmax: [100, 150, 250] },
  mrac: { wm: [3, 5, 6, 8], zm: [0.6, 0.8, 1.1], gamma: [5, 15, 30], pull: [0.4, 0.7, 1] },
}
const TRIAL_SECONDS = 6
const KICK_AT = 3

export function combinations(grid) {
  return Object.entries(grid).reduce((all, [k, vs]) => all.flatMap((c) => vs.map((v) => ({ ...c, [k]: v }))), [{}])
}

/**
 * Scores one setting on the nonlinear lab: recover from an 11° lean, then from a
 * shove at 3 s. Lower is better. Lean, distance and effort all cost; falling
 * is disqualifying.
 */
export function trial(mode, params, plant, { filter = 'ekf', seeds = 1 } = {}) {
  let score = 0
  let trace = null
  for (let k = 0; k < seeds; k++) {
    const sim = new Simulator(mode, { seed: 101 + k, params, assist: false })
    sim.plant = { ...plant }
    sim.filter = filter
    const path = []
    let last = 0
    for (let i = 0; i < TRIAL_SECONDS * 60; i++) {
      if (i === KICK_AT * 60) sim.setPush(1)
      if (i === KICK_AT * 60 + 12) sim.setPush(0)
      const { s, F } = sim.tick()
      if (Math.abs(s[2]) > Math.PI / 2 || Math.abs(s[0]) > 8) return { score: Infinity, trace: path }
      const jerk = F - last
      last = F
      score += (12 * s[2] * s[2] + 0.35 * s[0] * s[0] + 3e-5 * F * F + 6e-5 * jerk * jerk) / 60 / seeds
      if (k === 0 && i % 4 === 0) path.push(s[2])
    }
    trace = trace || path
  }
  return { score, trace }
}

/** Grid search as a generator, so the page can run it in small slices and draw each trial. */
export function* autotune(mode, current, plant, options = {}) {
  const seeds = mode === 'kf' || mode === 'pf' ? 2 : 1
  const cheap = mode === 'mpc' ? { nc: 30 } : mode === 'pf' ? { np: Math.min(current.np, 200) } : {}
  // The current setting is always trial number one, so tuning never makes things worse.
  const grid = [{}, ...combinations(GRIDS[mode])]
  let best = null
  let start = null
  for (let i = 0; i < grid.length; i++) {
    const t = trial(mode, { ...current, ...grid[i], ...cheap }, plant, { ...options, seeds })
    const improved = !best || t.score < best.score
    if (improved) best = { ...t, params: { ...current, ...grid[i] } }
    if (i === 0) start = t.score
    yield { done: i + 1, total: grid.length, score: t.score, trace: t.trace, improved, best, start }
  }
}
