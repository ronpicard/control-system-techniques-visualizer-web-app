import { describe, expect, it } from 'vitest'
import { accel, energy, G, linearise, NOMINAL, PHYSICS_DT, rk4, wrapAngle } from './physics'

const run = (s, F, p, seconds, dt = PHYSICS_DT) => {
  for (let i = 0; i < Math.round(seconds / dt); i++) s = rk4(s, F, p, dt)
  return s
}
const states = [
  [0, 0, 0.2, 0], [1, -0.7, 1.1, 2.3], [0, 2, -2.5, -4], [3, 0.1, Math.PI, 0.5], [0, 0, Math.PI / 2, -1],
]

describe('nonlinear cart-pole', () => {
  it('satisfies both equations of motion exactly', () => {
    for (const p of [NOMINAL, { M: 0.7, m: 2.3, l: 0.9, b: 0.4 }]) {
      for (const [, v, th, w] of states) {
        for (const F of [0, 35, -120]) {
          const [a, alpha] = accel(v, th, w, F, p)
          const cart = (p.M + p.m) * a + p.b * v - F - p.m * p.l * (w * w * Math.sin(th) - alpha * Math.cos(th))
          const pole = p.l * alpha - G * Math.sin(th) + a * Math.cos(th)
          expect(cart).toBeCloseTo(0, 9)
          expect(pole).toBeCloseTo(0, 9)
        }
      }
    }
  })

  it('matches Newton for the bob when a finger pulls on it', () => {
    const p = NOMINAL
    const [, v, th, w] = states[1]
    const fx = 7
    const fy = -4
    const [a, alpha] = accel(v, th, w, 0, p, fx, fy)
    // Bob acceleration and the rod tension that must act along the rod on both bodies.
    const ax = a + p.l * (alpha * Math.cos(th) - w * w * Math.sin(th))
    const ay = -p.l * (alpha * Math.sin(th) + w * w * Math.cos(th))
    const tx = p.m * ax - fx
    const ty = p.m * ay - fy + p.m * G
    expect(tx * Math.cos(th) - ty * Math.sin(th)).toBeCloseTo(0, 9) // no force across the rod
    expect(p.M * a).toBeCloseTo(-tx - p.b * v, 9)
  })

  it('conserves energy to a ten-thousandth of a joule over a minute without friction', () => {
    const p = { ...NOMINAL, b: 0 }
    const s0 = [0, 0.3, 0.4, 0]
    let s = s0
    let worst = 0
    let swing = 0
    for (let i = 0; i < 60 / PHYSICS_DT; i++) {
      s = rk4(s, 0, p, PHYSICS_DT)
      swing = Math.max(swing, Math.abs(s[2]))
      worst = Math.max(worst, Math.abs(energy(s, p) - energy(s0, p)))
    }
    expect(swing).toBeGreaterThan(Math.PI) // it really fell and swung
    expect(worst).toBeLessThan(1e-4)
  })

  it('conserves horizontal momentum without friction or force', () => {
    const p = { ...NOMINAL, b: 0 }
    const momentum = ([, v, th, w]) => (p.M + p.m) * v + p.m * p.l * w * Math.cos(th)
    const s0 = [0, 0.5, 0.3, 1]
    expect(momentum(run(s0, 0, p, 10))).toBeCloseTo(momentum(s0), 6)
  })

  it('loses energy with friction and settles hanging down', () => {
    const s = run([0, 0, 0.3, 0], 0, NOMINAL, 120)
    expect(energy(s, NOMINAL)).toBeCloseTo(-2 * NOMINAL.m * G * NOMINAL.l, 2)
    expect(Math.cos(s[2])).toBeCloseTo(-1, 3)
  })

  it('swings at the analytic small-oscillation frequency when hanging', () => {
    const p = { ...NOMINAL, b: 0 }
    const wn = Math.sqrt(((p.M + p.m) * G) / (p.M * p.l))
    const T = (2 * Math.PI) / wn
    const s = run([0, 0, Math.PI + 0.01, 0], 0, p, T, T / 2000)
    expect(s[2]).toBeCloseTo(Math.PI + 0.01, 5)
  })

  it('converges at fourth order', () => {
    const s0 = [0, 0, 1, 2]
    const ref = run(s0, 10, NOMINAL, 1, 1 / 8000)
    const err = (dt) => Math.abs(run(s0, 10, NOMINAL, 1, dt)[2] - ref[2])
    expect(err(1 / 25) / err(1 / 50)).toBeGreaterThan(12)
  })

  it('linearises to the finite-difference Jacobian', () => {
    const { A, B } = linearise(NOMINAL)
    const h = 1e-6
    for (const [row, k] of [[1, 0], [3, 1]]) {
      expect((accel(0, 0, 0, h, NOMINAL)[k] - accel(0, 0, 0, -h, NOMINAL)[k]) / (2 * h)).toBeCloseTo(B[row], 6)
      expect((accel(h, 0, 0, 0, NOMINAL)[k] - accel(-h, 0, 0, 0, NOMINAL)[k]) / (2 * h)).toBeCloseTo(A[row][1], 6)
      expect((accel(0, h, 0, 0, NOMINAL)[k] - accel(0, -h, 0, 0, NOMINAL)[k]) / (2 * h)).toBeCloseTo(A[row][2], 6)
    }
  })

  it('wraps angles into (−π, π]', () => {
    expect(wrapAngle(2 * Math.PI + 0.1)).toBeCloseTo(0.1)
    expect(wrapAngle(-3 * Math.PI + 0.1)).toBeCloseTo(-Math.PI + 0.1)
  })
})
