import { describe, expect, it } from 'vitest'
import { bode, closedLoop, loopGain, margins, poles } from './analysis'
import { CONTROLLERS, FUZZY_RULES, fuzzyInfer, invert, lyapunov2, memberships } from './controllers'
import { charPoly, cholesky, diag, eigenvalues, inverse, mul, roots, T } from './linalg'
import { lqr, riccatiResidual, solveRiccati } from './lqr'
import { defaults, MODES } from './modes'
import { accel, G, linearise, NOMINAL, rk4 } from './physics'

const automatic = MODES.map((m) => m.id).filter((id) => id !== 'manual' && id !== 'learn')
const ctx = { b: NOMINAL.b, dt: 1 / 60 }

describe('linear algebra', () => {
  it('finds eigenvalues, roots, inverses and Cholesky factors', () => {
    expect(charPoly([[2, 1], [1, 3]])).toEqual([1, -5, 5])
    expect(roots([1, -6, 11, -6]).map((r) => r[0]).map((v) => +v.toFixed(8))).toEqual([3, 2, 1])
    const e = eigenvalues([[0, 1], [-5, -2]])
    expect(e[0][0]).toBeCloseTo(-1, 9)
    expect(e[0][1]).toBeCloseTo(2, 9)
    const A = [[4, 1, 0], [1, 3, 1], [0, 1, 2]]
    mul(A, inverse(A)).flat().forEach((v, i) => expect(v).toBeCloseTo(i % 4 === 0 ? 1 : 0, 12))
    const L = cholesky(A)
    mul(L, T(L)).flat().forEach((v, i) => expect(v).toBeCloseTo(A.flat()[i], 12))
    expect(cholesky([[1, 2], [2, 1]])).toBeNull()
  })
})

describe('LQR', () => {
  it('matches the closed-form Riccati solution of a double integrator', () => {
    const P = solveRiccati([[0, 1], [0, 0]], [0, 1], diag([1, 0]), 1)
    ;[Math.SQRT2, 1, 1, Math.SQRT2].forEach((v, i) => expect(P.flat()[i]).toBeCloseTo(v, 10))
  })

  it('solves the Riccati equation across the whole slider range', () => {
    const { A, B } = linearise(NOMINAL)
    for (const [qth, qx, r] of [[1, 0.5, 0.1], [100, 20, 0.5], [300, 50, 100], [300, 50, 0.1], [1, 50, 100]]) {
      const { P, g } = lqr(NOMINAL, qth, qx, r)
      const size = Math.max(...P.flat().map(Math.abs))
      riccatiResidual(A, B, diag([qx, 0, qth, 0]), r, P).flat().forEach((v) => expect(Math.abs(v) / size).toBeLessThan(1e-6))
      expect(cholesky(P)).not.toBeNull()
      // Known property: with one cart weight, |K1| = √(Qx/R).
      expect(g[0]).toBeCloseTo(Math.sqrt(qx / r), 5)
      expect(poles(NOMINAL, { g }).every((p) => p.re < 0)).toBe(true)
    }
  })

  it('cannot be beaten by nearby gains, and P gives the true cost', () => {
    const { A, B } = linearise(NOMINAL)
    const { P, g } = lqr(NOMINAL, 100, 20, 0.5)
    const x0 = [0.3, 0, 0.1, 0]
    const cost = (k) => {
      let x = x0
      let J = 0
      const dt = 1e-3
      const f = (s) => {
        const u = k.reduce((a, v, i) => a + v * s[i], 0)
        return A.map((r, i) => r.reduce((a, v, j) => a + v * s[j], 0) + B[i] * u)
      }
      for (let i = 0; i < 15000; i++) {
        const u = k.reduce((a, v, j) => a + v * x[j], 0)
        J += (20 * x[0] ** 2 + 100 * x[2] ** 2 + 0.5 * u * u) * dt
        const d1 = f(x)
        const d2 = f(x.map((v, j) => v + dt * d1[j]))
        x = x.map((v, j) => v + (dt / 2) * (d1[j] + d2[j]))
      }
      return J
    }
    const best = cost(g)
    const predicted = x0.reduce((s, a, i) => s + x0.reduce((q, b, j) => q + a * P[i][j] * b, 0), 0)
    expect(best / predicted).toBeCloseTo(1, 2)
    for (let i = 0; i < 4; i++) for (const k of [0.8, 1.25]) expect(cost(g.map((v, j) => (j === i ? v * k : v)))).toBeGreaterThan(best)
  })

  it('has the textbook guaranteed margins: PM ≥ 60°, gain up without limit, down by 6 dB', () => {
    for (const [q, x, r] of [[100, 20, 0.5], [300, 50, 0.1], [1, 1, 100]]) {
      const m = margins(NOMINAL, { g: lqr(NOMINAL, q, x, r).g })
      expect(m.pm).toBeGreaterThanOrEqual(59.99)
      expect(m.up).toBe(Infinity)
      expect(m.down).toBeLessThanOrEqual(-6.02)
    }
  })
})

describe('poles and Bode', () => {
  it('has one unstable open-loop pole, at √((M+m)g/Ml) without friction', () => {
    const p = poles({ ...NOMINAL, b: 0 }, { g: [0, 0, 0, 0] })
    expect(p.filter((q) => q.re > 1e-6)).toHaveLength(1)
    expect(p[0].re).toBeCloseTo(Math.sqrt((3 * G) / 3), 8)
  })

  it('matches the hand-derived force-to-angle transfer function', () => {
    // θ/F = −s / (M·l·s³ + b·l·s² − (M+m)g·s − b·g)
    const { M, m, l, b } = NOMINAL
    for (const w of [0.05, 1, 4, 30]) {
      const den = [-b * l * w * w - b * G, -M * l * w ** 3 - (M + m) * G * w]
      const mag = w / Math.hypot(...den)
      const [re, im] = loopGain(NOMINAL, { g: [0, 0, -1, 0] }, w)
      expect(Math.hypot(re, im)).toBeCloseTo(mag, 10)
    }
  })

  it('agrees with the closed loop: scaling gain past a margin destabilises it', () => {
    const lin = { g: CONTROLLERS.fz.linear(defaults('fz')).g }
    const m = margins(NOMINAL, lin)
    const at = (db) => poles(NOMINAL, { g: lin.g.map((v) => v * 10 ** (db / 20)) }).every((p) => p.re < 0)
    expect(m.stable).toBe(true)
    expect(at(m.down + 0.1)).toBe(true)
    expect(at(m.down - 0.1)).toBe(false)
  })

  it('needs Ki above b·g when plain PID ignores the cart', () => {
    const at = (ki) => CONTROLLERS.pid.linear({ kp: 120, ki, kd: 24, pull: 0 })
    const right = (ki) => poles(NOMINAL, at(ki)).some((p) => p.re > 1e-6)
    expect(right(NOMINAL.b * G - 1)).toBe(true)
    expect(right(NOMINAL.b * G + 1)).toBe(false)
  })

  it('unwraps phase continuously', () => {
    const { pts } = bode(NOMINAL, CONTROLLERS.lqr.linear(defaults('lqr'), ctx))
    for (let i = 1; i < pts.length; i++) expect(Math.abs(pts[i].ph - pts[i - 1].ph)).toBeLessThan(30)
  })
})

describe('controllers', () => {
  it('predict their own small-signal behaviour: linear() equals the derivative of step()', () => {
    for (const id of automatic.filter((m) => m !== 'bb' && m !== 'mpc')) {
      const c = CONTROLLERS[id]
      const p = defaults(id)
      const lin = c.linear(p, ctx)
      for (let j = 0; j < 4; j++) {
        const h = 1e-5
        const s = [0, 0, 0, 0]
        s[j] = h
        const F = c.step(c.init(s), s, p, { ...ctx, dt: 0 }).F / h
        expect(F / (Math.abs(lin.g[j]) + 1), `${id} gain ${j}`).toBeCloseTo(lin.g[j] / (Math.abs(lin.g[j]) + 1), 3)
      }
    }
  })

  it('have every default closed loop strictly stable', () => {
    for (const id of automatic.filter((m) => m !== 'bb')) {
      const lin = CONTROLLERS[id].linear(defaults(id), ctx)
      expect(eigenvalues(closedLoop(NOMINAL, lin)).every((e) => e[0] < -0.05), id).toBe(true)
    }
  })

  it('push toward the lean, and lean toward the target', () => {
    for (const id of automatic.filter((m) => m !== 'mpc')) {
      const c = CONTROLLERS[id]
      const p = defaults(id)
      expect(c.step(c.init([0, 0, 0.2, 0]), [0, 0, 0.2, 0], p, ctx).F, id).toBeGreaterThan(0)
      // Too far right: drive further right first, so the pole tips left and pulls the cart home.
      expect(c.step(c.init([0.5, 0, 0, 0]), [0.5, 0, 0, 0], p, ctx).F, id).toBeGreaterThan(0)
    }
  })

  it('invert the nonlinear plant exactly at large angles', () => {
    for (const th of [0.1, 0.8, -1.2]) {
      const s = [0, 0.4, th, 1.5]
      const F = invert(s, -7, NOMINAL)
      expect(accel(s[1], s[2], s[3], F, NOMINAL)[1]).toBeCloseTo(-7, 9)
    }
  })

  it('keep fuzzy rules antisymmetric and saturating', () => {
    FUZZY_RULES.forEach((r, i) => r.forEach((v, j) => expect(v).toBe(-FUZZY_RULES[4 - i][4 - j] || 0)))
    for (const v of [-9, -0.31, 0, 0.1, 0.45, 9]) expect(memberships(v, 0.3).reduce((a, b) => a + b)).toBeCloseTo(1, 12)
    const p = defaults('fz')
    expect(fuzzyInfer(3, 0, p).F).toBeCloseTo(p.fmax, 9)
    expect(fuzzyInfer(0, 0, p).F).toBe(0)
  })

  it('solve the MRAC Lyapunov equation', () => {
    const Am = [[0, 1], [-36, -9.6]]
    const P = lyapunov2(6, 0.8)
    const L = mul(T(Am), P).map((r, i) => r.map((v, j) => v + mul(P, Am)[i][j]))
    ;[-1, 0, 0, -1].forEach((v, i) => expect(L.flat()[i]).toBeCloseTo(v, 12))
  })

  it('keep MPC plans inside the force limit and no worse than their warm start', () => {
    const p = { ...defaults('mpc'), fmax: 40 }
    let seed = 0.3
    const rng = { normal: () => Math.sin((seed += 1.7)) * 1.5 }
    const { info } = CONTROLLERS.mpc.step({ plan: null }, [0.4, 0, 0.3, 0], p, { ...ctx, rng })
    expect(info.candidates.every((c) => [...c.plan].every((f) => Math.abs(f) <= 40))).toBe(true)
    expect(info.cost).toBeLessThanOrEqual(info.candidates[0].cost)
    expect(info.count).toBeGreaterThan(p.nc * 0.9)
    let s = [0.4, 0, 0.3, 0]
    s = rk4(s, info.plan[0], { ...NOMINAL }, 0.05)
    s.forEach((v, i) => expect(info.best.path[0][i]).toBeCloseTo(v, 12))
  })
})
