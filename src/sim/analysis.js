import { cDiv, cMul, cSub, eigenvalues, zeros } from './linalg.js'
import { linearise } from './physics.js'

/** Closed-loop A matrix for F = g·x + ∫gi·x dt, with the integrator as a fifth state. */
export function closedLoop(plant, lin) {
  const { A, B } = linearise(plant)
  const n = lin.gi ? 5 : 4
  const C = zeros(n)
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) C[i][j] = A[i][j] + B[i] * lin.g[j]
    if (lin.gi) C[i][4] = B[i]
  }
  if (lin.gi) for (let j = 0; j < 4; j++) C[4][j] = lin.gi[j]
  return C
}
export const poles = (plant, lin) => eigenvalues(closedLoop(plant, lin)).map(([re, im]) => ({ re, im }))

/** State response (jωI − A)⁻¹B to a unit sinusoidal force. */
function response(A, B, w) {
  const M = A.map((r, i) => [...r.map((v, j) => [-v, i === j ? w : 0]), [B[i], 0]])
  for (let c = 0; c < 4; c++) {
    let p = c
    for (let r = c + 1; r < 4; r++) if (Math.hypot(...M[r][c]) > Math.hypot(...M[p][c])) p = r
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = 0; r < 4; r++) {
      if (r === c) continue
      const f = cDiv(M[r][c], M[c][c])
      for (let k = c; k < 5; k++) M[r][k] = cSub(M[r][k], cMul(f, M[c][k]))
    }
  }
  return M.map((r, i) => cDiv(r[4], r[i]))
}

/** Loop gain broken at the motor: L(jω) = −(g + gi/jω)·(jωI − A)⁻¹B, closed loop 1 + L = 0. */
export function loopGain(plant, lin, w) {
  const { A, B } = linearise(plant)
  const X = response(A, B, w)
  let L = [0, 0]
  for (let j = 0; j < 4; j++) {
    const k = [lin.g[j], lin.gi ? -lin.gi[j] / w : 0]
    L = cSub(L, cMul(k, X[j]))
  }
  return L
}
/** Plant only: force to angle, for modes with no feedback. */
export const plantGain = (plant, w) => {
  const { A, B } = linearise(plant)
  return response(A, B, w)[2]
}

const RAD = 180 / Math.PI
export function bode(plant, lin, { from = -2, to = 2, n = 240 } = {}) {
  const open = !lin.gi && lin.g.every((v) => v === 0)
  const at = (w) => (open ? plantGain(plant, w) : loopGain(plant, lin, w))
  const pts = []
  let prev = null
  for (let i = 0; i < n; i++) {
    const w = 10 ** (from + ((to - from) * i) / (n - 1))
    const L = at(w)
    let ph = Math.atan2(L[1], L[0]) * RAD
    if (prev !== null) ph += 360 * Math.round((prev - ph) / 360)
    prev = ph
    pts.push({ w, db: 20 * Math.log10(Math.max(1e-12, Math.hypot(...L))), ph })
  }
  // Report phase in the conventional window: high-frequency end between −360° and 0°.
  const shift = 360 * Math.ceil(pts[n - 1].ph / 360)
  if (shift) pts.forEach((p) => (p.ph -= shift))
  return { pts, open, margins: open ? null : margins(plant, lin) }
}

/**
 * Stability margins at the motor. An open-loop unstable plant has a gain margin
 * in both directions: too much gain and too little gain both let it fall.
 */
export function margins(plant, lin) {
  const stable = poles(plant, lin).filter((p) => Math.hypot(p.re, p.im) > 1e-6).every((p) => p.re < 0)
  let pm = Infinity
  let up = Infinity
  let down = 0
  let wc = null
  let prev = null
  const N = 3000
  for (let i = 0; i <= N; i++) {
    const w = 10 ** (-3 + (6 * i) / N)
    const L = loopGain(plant, lin, w)
    const mag = Math.hypot(...L)
    if (prev) {
      if ((prev.mag - 1) * (mag - 1) <= 0) {
        const margin = Math.abs(Math.atan2(-L[1], -L[0])) * RAD
        if (margin < pm) {
          pm = margin
          wc = w
        }
      }
      if (prev.L[1] * L[1] <= 0 && L[0] < 0 && prev.L[0] < 0) {
        const t = prev.L[1] / (prev.L[1] - L[1] || 1)
        const re = -(prev.L[0] + t * (L[0] - prev.L[0]))
        if (re < 1) up = Math.min(up, 1 / re)
        else down = Math.max(down, 1 / re)
      }
    }
    prev = { L, mag }
  }
  const db = (k) => 20 * Math.log10(k)
  return {
    stable,
    pm: Number.isFinite(pm) ? pm : null,
    wc,
    delay: wc ? pm / RAD / wc : null,
    up: up === Infinity ? Infinity : db(up),
    down: down === 0 ? -Infinity : db(down),
  }
}
