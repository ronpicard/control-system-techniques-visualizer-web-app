import { add, diag, eye, mul, scale, solve, symmetrise, T } from './linalg.js'
import { linearise } from './physics.js'

/**
 * Stabilising solution of the continuous Riccati equation
 *   AᵀP + PA − P·B·R⁻¹·Bᵀ·P + Q = 0
 * via the matrix sign function of the Hamiltonian (Newton iteration with
 * determinant scaling).
 */
export function solveRiccati(A, B, Q, R) {
  const n = A.length
  const S = B.map((bi) => B.map((bj) => (bi * bj) / R))
  let Z = [
    ...A.map((r, i) => [...r, ...S[i].map((v) => -v)]),
    ...Q.map((r, i) => [...r.map((v) => -v), ...T(A)[i].map((v) => -v)]),
  ]
  for (let it = 0; it < 100; it++) {
    const { X: Zi, det } = solve(Z, eye(2 * n))
    const c = Math.abs(det) ** (-1 / (2 * n))
    const next = add(scale(Z, c / 2), scale(Zi, 1 / (2 * c)))
    const change = Math.max(...add(next, Z, -1).flat().map(Math.abs))
    const size = Math.max(...next.flat().map(Math.abs))
    Z = next
    if (change < 1e-13 * size) break
  }
  // [W12; W22 + I]·P = −[W11 + I; W21], solved in the least-squares sense.
  const I = eye(n)
  const L = [...Z.slice(0, n).map((r) => r.slice(n)), ...add(Z.slice(n).map((r) => r.slice(n)), I)]
  const M = scale([...add(Z.slice(0, n).map((r) => r.slice(0, n)), I), ...Z.slice(n).map((r) => r.slice(0, n))], -1)
  return symmetrise(solve(mul(T(L), L), mul(T(L), M)).X)
}

export function riccatiResidual(A, B, Q, R, P) {
  const PB = mul(P, B.map((b) => [b]))
  const PA = mul(P, A)
  return add(add(add(PA, T(PA)), scale(mul(PB, T(PB)), 1 / R), -1), Q)
}

const cache = new Map()
/**
 * LQR for the cart-pole with J = ∫(Qx·x² + Qθ·θ² + R·F²)dt.
 * Returns g with F = g·[x, ẋ, θ, θ̇] (so g = −K) and the cost-to-go matrix P.
 * Qx has a small floor: with no weight at all the cart mode is not detectable.
 */
export function lqr(plant, Qth, Qx, R) {
  const key = [plant.M, plant.m, plant.l, plant.b, Qth, Qx, R].join()
  let hit = cache.get(key)
  if (!hit) {
    const { A, B } = linearise(plant)
    const P = solveRiccati(A, B, diag([Math.max(Qx, 0.01), 0, Qth, 0]), R)
    const g = P[0].map((_, j) => -B.reduce((s, b, i) => s + b * P[i][j], 0) / R)
    hit = { g, P }
    if (cache.size > 200) cache.clear()
    cache.set(key, hit)
  }
  return hit
}

