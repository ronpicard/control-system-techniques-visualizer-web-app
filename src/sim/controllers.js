import { lqr } from './lqr.js'
import { clamp, energy, G, NOMINAL, rk4, wrapAngle } from './physics.js'

/**
 * Every controller is a pure function `step(mem, s, p, ctx) → { F, mem, info }`.
 *   s    state the controller is allowed to see: [x − target, ẋ, θ (wrapped), θ̇]
 *   p    slider values
 *   ctx  { dt, rng, b } where b is the rail friction (assumed known; bob mass is not)
 * Memory is never mutated, so any past frame can be restored exactly.
 */
const sat = (F, max) => clamp(F, -max, max)
const model = (ctx) => (ctx.b === NOMINAL.b ? NOMINAL : { ...NOMINAL, b: ctx.b })

/**
 * Outer cart loop. The cart is underactuated: to move it right the pendulum has
 * to lean right first. The loop steers the bob's horizontal position
 * y = x + l·sin θ (the flat output of the model, ÿ ≈ g·θ) instead of the cart's,
 * which removes the non-minimum-phase kick. `pull` is its natural frequency in
 * rad/s; the result is the lean angle to ask the inner loop for.
 */
export const cartLoop = (pull) => [(pull * pull) / G, (1.8 * pull) / G]
const L0 = NOMINAL.l
const bobState = (s) => [clamp(s[0], -1.5, 1.5) + L0 * Math.sin(s[2]), s[1] + L0 * Math.cos(s[2]) * s[3]]
const leanFor = (s, pull) => {
  const [c0, c1] = cartLoop(pull)
  const [y, yd] = bobState(s)
  return clamp(-(c0 * y + c1 * yd), -0.3, 0.3)
}
/** Linear gains of k·(θ − lean) + kd·θ̇ on [x, ẋ, θ, θ̇]. */
const gainsWithCart = (k, kd, pull) => {
  const [c0, c1] = cartLoop(pull)
  return [k * c0, k * c1, k * (1 + c0 * L0), kd + k * c1 * L0]
}

export const pid = {
  init: () => ({ i: 0 }),
  step(mem, s, p, ctx) {
    const lean = leanFor(s, p.pull)
    const e = s[2] - lean
    const i = clamp(mem.i + e * ctx.dt, -3, 3)
    const raw = p.kp * e + p.ki * i + p.kd * s[3]
    const F = sat(raw, p.fmax)
    // Anti-windup: stop integrating while the motor is saturated and i would push further.
    const windup = raw !== F && Math.sign(raw) === Math.sign(e)
    return { F, mem: { i: windup ? mem.i : i }, info: { P: p.kp * e, I: p.ki * i, D: p.kd * s[3] } }
  },
  linear(p) {
    const g = gainsWithCart(p.kp, p.kd, p.pull)
    return { g, gi: p.ki > 0 ? gainsWithCart(p.ki, 0, p.pull) : null }
  },
}

const lqrGains = (p, ctx) => lqr(model(ctx), p.qth, p.qx, p.r)
export const stateFeedback = {
  init: () => ({}),
  step(mem, s, p, ctx) {
    const { g } = lqrGains(p, ctx)
    const e = [clamp(s[0], -1.5, 1.5), s[1], s[2], s[3]]
    const F = sat(g.reduce((a, k, i) => a + k * e[i], 0), p.fmax)
    const cost = p.qx * s[0] * s[0] + p.qth * s[2] * s[2] + p.r * F * F
    return { F, mem, info: { cost } }
  },
  linear: (p, ctx) => ({ g: lqrGains(p, ctx).g, gi: null }),
}

/** Sliding variable s = θ̇ + λ·(θ − lean). On s = 0 the pendulum decays to the lean angle at rate λ. */
export const surface = (s, p) => s[3] + p.lambda * (s[2] - leanFor(s, p.pull))
export const bangBang = {
  rate: 4,
  init: () => ({ sign: 0, switches: 0 }),
  step(mem, s, p) {
    const v = surface(s, p)
    const sign = v > p.db ? 1 : v < -p.db ? -1 : 0
    const flipped = sign !== 0 && mem.sign !== 0 && sign !== mem.sign
    return {
      F: sign * p.fmax,
      mem: { sign: sign || mem.sign, switches: mem.switches + (flipped ? 1 : 0) },
      info: { surface: v, lean: leanFor(s, p.pull), switches: mem.switches + (flipped ? 1 : 0) },
    }
  },
  linear: () => null,
}

/** Force that makes θ̈ equal `want` exactly in the nonlinear model. */
export function invert(s, want, p) {
  const sn = Math.sin(s[2])
  const cs = Math.cos(s[2])
  const total = p.M + p.m
  const safe = Math.abs(cs) < 0.15 ? 0.15 * (cs < 0 ? -1 : 1) : cs
  return (total * G * sn - p.l * (total - p.m * cs * cs) * want) / safe - p.m * p.l * s[3] * s[3] * sn + p.b * s[1]
}
export const inversion = {
  init: () => ({}),
  step(mem, s, p, ctx) {
    const lean = leanFor(s, p.pull)
    const want = -2 * p.zeta * p.wn * s[3] - p.wn * p.wn * (s[2] - lean)
    return { F: sat(invert(s, want, model(ctx)), p.fmax), mem, info: { want } }
  },
  linear(p, ctx) {
    const n = model(ctx)
    const ml = n.M * n.l
    const g = gainsWithCart(ml * p.wn * p.wn, 2 * p.zeta * p.wn * ml, p.pull)
    return { g: [g[0], g[1] + n.b, g[2] + (n.M + n.m) * G, g[3]], gi: null }
  },
}

// ---------------------------------------------------------------- fuzzy logic
export const FUZZY_LABELS = ['NB', 'NS', 'ZE', 'PS', 'PB']
/** Output label index minus 2: the diagonal (Mac Vicar–Whelan) rule base, clipped to ±2. */
export const FUZZY_RULES = [0, 1, 2, 3, 4].map((i) => [0, 1, 2, 3, 4].map((j) => clamp(i + j - 4, -2, 2)))
/** Triangular memberships with saturating shoulders, so large errors still count as "big". */
export function memberships(v, width) {
  const u = clamp(v / width, -2, 2)
  return [-2, -1, 0, 1, 2].map((c) => Math.max(0, 1 - Math.abs(u - c)))
}
export function fuzzyInfer(th, w, p) {
  const mTh = memberships(th, p.tw)
  const mW = memberships(w, p.dw)
  const fires = []
  let num = 0
  let den = 0
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const strength = mTh[i] * mW[j] // AND as a product
      if (strength <= 0) continue
      const out = FUZZY_RULES[i][j]
      num += (strength * out) / 2
      den += strength
      fires.push({ i, j, out, strength })
    }
  }
  return { F: (num / den) * p.fmax, fires, mTh, mW }
}
export const fuzzy = {
  init: () => ({}),
  step(mem, s, p) {
    const th = s[2] - leanFor(s, p.pull)
    const r = fuzzyInfer(th, s[3], p)
    return { F: r.F, mem, info: { fires: r.fires, th, w: s[3], rules: r.fires.length } }
  },
  linear(p) {
    const h = 1e-6
    const kp = fuzzyInfer(h, 0, p).F / h
    const kd = fuzzyInfer(0, h, p).F / h
    return { g: gainsWithCart(kp, kd, p.pull), gi: null }
  },
}

// ----------------------------------------------------------------------- MRAC
/** Solution of AmᵀP + P·Am = −I for the second-order reference model. */
export function lyapunov2(wn, zeta) {
  const k = wn * wn
  const d = 2 * zeta * wn
  const p12 = 1 / (2 * k)
  const p22 = (1 + 2 * p12) / (2 * d)
  const p11 = d * p12 + k * p22
  return [
    [p11, p12],
    [p12, p22],
  ]
}
/** Deliberately timid gains: about half of what the reference model needs. */
const MRAC_START = { kp: 80, kd: 14, kr: 50 }
const RATE = 1.2
export const mrac = {
  init: (s) => ({ ...MRAC_START, m: [s ? s[2] : 0, s ? s[3] : 0] }),
  step(mem, s, p, ctx) {
    const { dt } = ctx
    const lean = leanFor(s, p.pull)
    const w2 = p.wm * p.wm
    // Reference model θ̈m = −2ζωθ̇m − ω²(θm − lean), semi-implicit Euler.
    const md = mem.m[1] + dt * (-2 * p.zm * p.wm * mem.m[1] - w2 * (mem.m[0] - lean))
    const m = [mem.m[0] + dt * md, md]
    const e = [s[2] - m[0], s[3] - m[1]]
    const P = lyapunov2(p.wm, p.zm)
    const eps = w2 * (P[0][1] * e[0] + P[1][1] * e[1])
    const raw = mem.kp * s[2] + mem.kd * s[3] - mem.kr * lean + ctx.b * s[1]
    const F = sat(raw, p.fmax)
    // Lyapunov update, projected onto a safe box and paused while saturated.
    const phi2 = s[2] * s[2] + lean * lean + 0.06 * s[3] * s[3]
    const rate = raw === F && Math.abs(eps) > 0.02 ? (p.gamma * dt) / (0.01 + phi2) : 0
    const next = {
      kp: clamp(mem.kp + rate * RATE * eps * s[2], 40, 400),
      kd: clamp(mem.kd + rate * RATE * 0.06 * eps * s[3], 6, 80),
      kr: clamp(mem.kr - rate * RATE * eps * lean, 30, 300),
      m,
    }
    return { F, mem: next, info: { ref: m[0], e: e[0], kp: next.kp, kd: next.kd, kr: next.kr } }
  },
  linear(p, ctx, mem) {
    const k = mem || MRAC_START
    const r = gainsWithCart(k.kr, 0, p.pull)
    return { g: [r[0], r[1] + ctx.b, k.kp + r[2] - k.kr, k.kd + r[3]], gi: null }
  },
}

// ------------------------------------------------------------------------ MPC
export const MPC_DT = 0.05
const mpcWeights = (p) => ({ qth: p.wt, qx: p.wx, r: p.wf / 100 })
const quad = (P, s) => {
  let v = 0
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) v += s[i] * P[i][j] * s[j]
  return v
}
/** Rolls one force plan through the nonlinear model. Cost-to-go beyond the horizon is xᵀPx. */
export function rollout(s0, plan, p, plant, P, path) {
  let s = s0
  let cost = 0
  const r = p.wf / 100
  for (let h = 0; h < plan.length; h++) {
    s = rk4(s, plan[h], plant, MPC_DT)
    if (path) path.push(s)
    if (Math.abs(s[2]) > 1.45) return cost + 1e6 * (plan.length - h)
    cost += (p.wt * s[2] * s[2] + p.wx * s[0] * s[0] + r * plan[h] * plan[h]) * MPC_DT
  }
  return cost + quad(P, s)
}
export const mpc = {
  init: () => ({ plan: null }),
  /**
   * Sampling MPC over the nonlinear model with force limits built in. Candidates
   * are the shifted previous plan, the clamped LQR roll-out (the usual feasible
   * warm start), and random perturbations of the best plan so far.
   */
  step(mem, s0, p, ctx) {
    const plant = model(ctx)
    const w = mpcWeights(p)
    const { g, P } = lqr(plant, w.qth, w.qx, w.r)
    const H = Math.round(p.hz)
    const s = [clamp(s0[0], -1.5, 1.5), s0[1], s0[2], s0[3]]
    const candidates = []
    const consider = (plan) => {
      const path = []
      const cost = rollout(s, plan, p, plant, P, path)
      candidates.push({ plan, cost, path })
      return cost
    }
    const warm = new Float64Array(H)
    let q = s
    for (let h = 0; h < H; h++) {
      warm[h] = sat(g[0] * q[0] + g[1] * q[1] + g[2] * q[2] + g[3] * q[3], p.fmax)
      q = rk4(q, warm[h], plant, MPC_DT)
    }
    consider(warm)
    if (mem.plan) {
      const f = ctx.dt / MPC_DT
      consider(Float64Array.from({ length: H }, (_, h) => {
        const a = mem.plan[Math.min(h, mem.plan.length - 1)]
        const b = mem.plan[Math.min(h + 1, mem.plan.length - 1)]
        return a + (b - a) * f
      }))
    }
    let best = candidates.reduce((a, b) => (b.cost < a.cost ? b : a))
    const rounds = 4
    const batch = Math.max(1, Math.floor((p.nc - candidates.length) / rounds))
    for (let r = 0; r < rounds; r++) {
      const spread = (p.fmax * 0.35) / 2.6 ** r
      const base = best.plan
      for (let c = 0; c < batch; c++) {
        // Correlated noise: neighbouring steps move together, as a motor would.
        let n = ctx.rng.normal()
        consider(Float64Array.from(base, (v) => {
          n = 0.7 * n + 0.71 * ctx.rng.normal()
          return sat(v + spread * n, p.fmax)
        }))
      }
      best = candidates.reduce((a, b) => (b.cost < a.cost ? b : a))
    }
    return {
      F: best.plan[0],
      mem: { plan: best.plan },
      info: { plan: best.plan, cost: best.cost, best, candidates, count: candidates.length, shift: s0[0] - s[0] },
    }
  },
  linear(p, ctx) {
    const w = mpcWeights(p)
    return { g: lqr(model(ctx), w.qth, w.qx, w.r).g, gi: null }
  },
}

export const manual = { init: () => ({}), step: (mem) => ({ F: 0, mem, info: {} }), linear: () => ({ g: [0, 0, 0, 0], gi: null }) }

// --------------------------------------------------------- swing-up assistant
/**
 * Energy pumping (Åström & Furuta): dE/dt = −m·l·θ̇·cosθ·ẍ, so choosing
 * ẍ ∝ E·θ̇·cosθ always moves the energy E towards zero, its upright value.
 */
export function swingUp(s, ctx, fmax = 120) {
  const p = model(ctx)
  const th = wrapAngle(s[2])
  const E = energy([0, 0, th, s[3]], p)
  const drive = s[3] * Math.cos(th)
  const kick = Math.abs(s[3]) < 0.05 && Math.cos(th) < -0.95 ? 3 : 0
  const u = clamp(0.9 * E * drive, -9, 9) - 1.2 * clamp(s[0], -2, 2) - 1.4 * s[1] + kick
  const sn = Math.sin(th)
  const F = (p.M + p.m * sn * sn) * u - p.m * p.l * s[3] * s[3] * sn + p.m * G * sn * Math.cos(th) + p.b * s[1]
  return sat(F, fmax)
}

export const CONTROLLERS = {
  pid, lqr: stateFeedback, kf: stateFeedback, pf: stateFeedback, bb: bangBang, mpc, fz: fuzzy, di: inversion, mrac, manual,
}
