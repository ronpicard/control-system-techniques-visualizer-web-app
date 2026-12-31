import { describe, expect, it } from 'vitest'
import {
  ekf, initialParticles, measurementNoise, particleFilter, processNoise, systematic, ukf, weightedSigma,
} from './estimators'
import { add, cholesky, diag, eye, inverse, mul, T } from './linalg'
import { linearise, NOMINAL, rk4, TICK } from './physics'
import { createRng } from './rng'

const { A, B } = linearise(NOMINAL)
const Ad = add(eye(4), A, TICK)
const linear = (x, u) => Ad.map((r, i) => r.reduce((s, v, j) => s + v * x[j], 0) + B[i] * TICK * u)
const Q = processNoise(0.05)
const R = measurementNoise(0.04)
const start = { x: [0.1, 0, 0.05, 0.2], P: diag([0.02, 0.05, 0.03, 0.08]) }

/** Independent textbook Kalman filter, information form for the update. */
function reference(b, u, z) {
  const xp = linear(b.x, u)
  const Pp = add(mul(mul(Ad, b.P), T(Ad)), Q)
  const H = [[1, 0, 0, 0], [0, 0, 1, 0]]
  const Ri = inverse(R)
  const P = inverse(add(inverse(Pp), mul(mul(T(H), Ri), H)))
  const K = mul(mul(P, T(H)), Ri)
  const y = [z[0] - xp[0], z[1] - xp[2]]
  return { x: xp.map((v, i) => v + K[i][0] * y[0] + K[i][1] * y[1]), P }
}

describe('Kalman filters', () => {
  it.each([['EKF', ekf], ['UKF', ukf]])('%s equals the exact Kalman filter on a linear model', (_, step) => {
    let a = start
    let b = start
    for (const [u, z] of [[3, [0.12, 0.04]], [-5, [0.08, 0.09]], [0, [0.1, 0.02]], [8, [0.15, 0.0]]]) {
      a = step(a, u, z, Q, R, linear)
      b = reference(b, u, z)
      a.x.forEach((v, i) => expect(v).toBeCloseTo(b.x[i], 8))
      a.P.flat().forEach((v, i) => expect(v).toBeCloseTo(b.P.flat()[i], 8))
    }
  })

  it.each([['EKF', ekf], ['UKF', ukf]])('%s covariance stays positive definite and honest (NEES ≈ 4)', (_, step) => {
    let total = 0
    let count = 0
    for (let seed = 1; seed <= 25; seed++) {
      const rng = createRng(seed)
      const L = cholesky(start.P)
      const e = [0, 1, 2, 3].map(() => rng.normal())
      let truth = start.x.map((v, i) => v + L[i].reduce((s, l, j) => s + l * e[j], 0))
      let b = start
      for (let k = 0; k < 90; k++) {
        const u = 100 * b.x[2] + 30 * b.x[3]
        truth = rk4(truth, u, NOMINAL, TICK).map((v, i) => v + Math.sqrt(Q[i][i]) * rng.normal())
        b = step(b, u, [truth[0] + 0.02 * rng.normal(), truth[2] + 0.04 * rng.normal()], Q, R)
        expect(cholesky(b.P)).not.toBeNull()
        const d = truth.map((v, i) => [v - b.x[i]])
        total += mul(mul(T(d), inverse(b.P)), d)[0][0]
        count++
      }
    }
    // Averages 4 (one per state) when P describes the real error. Serial correlation widens the band.
    expect(total / count).toBeGreaterThan(3)
    expect(total / count).toBeLessThan(5.2)
  })
})

describe('particle filter', () => {
  it('resamples in proportion to weight', () => {
    const counts = [0, 0, 0]
    systematic([0.5, 0.2, 0.3], 1000, createRng(3)).forEach((i) => counts[i]++)
    ;[500, 200, 300].forEach((n, i) => expect(Math.abs(counts[i] - n)).toBeLessThanOrEqual(1))
  })

  it('agrees with the Kalman filter when both see the same data', () => {
    const rng = createRng(11)
    let truth = [0, 0, 0.1, 0]
    let k = { x: [0, 0, 0, 0], P: diag([0.01, 0.04, 0.09, 0.09]) }
    let c = initialParticles(4000, rng)
    let gap = 0
    for (let i = 0; i < 60; i++) {
      const u = 110 * k.x[2] + 35 * k.x[3]
      truth = rk4(truth, u, NOMINAL, TICK)
      const z = [truth[0] + 0.02 * rng.normal(), truth[2] + 0.04 * rng.normal()]
      k = ekf(k, u, z, processNoise(0.05), measurementNoise(0.04))
      c = particleFilter(c, u, z, 0.05, 0.04, rng)
      expect([...c.w].reduce((a, b) => a + b)).toBeCloseTo(1, 9)
      expect(c.neff).toBeLessThanOrEqual(4000.001)
      if (i >= 20) gap += Math.abs(c.x[2] - k.x[2]) / 40
    }
    expect(gap).toBeLessThan(0.012)
    expect(weightedSigma(c, 2)).toBeLessThan(0.03)
  })
})
