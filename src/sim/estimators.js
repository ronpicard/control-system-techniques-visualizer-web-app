import { add, cholesky, diag, eye, mul, scale, symmetrise, T, zeros } from './linalg.js'
import { NOMINAL, rk4, TICK, wrapAngle } from './physics.js'

/** The filters measure cart position and angle; both rates must be inferred. */
const H = [
  [1, 0, 0, 0],
  [0, 0, 1, 0],
]
const inv2 = (S) => {
  const d = S[0][0] * S[1][1] - S[0][1] * S[1][0]
  return [
    [S[1][1] / d, -S[0][1] / d],
    [-S[1][0] / d, S[0][0] / d],
  ]
}

/** Angle sensor σ in rad; the position sensor uses half that number in metres. */
export const measurementNoise = (sigma) => diag([(sigma / 2) ** 2, sigma ** 2])
/**
 * Process noise per tick: unmodelled accelerations of size σp, entering
 * the two rates (position follows by integration), plus a tiny floor.
 */
export const processNoise = (sigma) => diag([1e-8, sigma ** 2, 1e-8, sigma ** 2])

export const initialBelief = () => ({ x: [0, 0, 0, 0], P: diag([0.01, 0.04, 0.09, 0.09]) })
export const model = (x, u, plant = NOMINAL) => rk4(x, u, plant, TICK)

function jacobian(f, x) {
  const J = zeros(4)
  const h = 1e-5
  for (let j = 0; j < 4; j++) {
    const a = [...x]
    const b = [...x]
    a[j] += h
    b[j] -= h
    const fa = f(a)
    const fb = f(b)
    for (let i = 0; i < 4; i++) J[i][j] = (fa[i] - fb[i]) / (2 * h)
  }
  return J
}

const innovation = (z, x, th) => [z[0] - x, wrapAngle(z[1] - th)]

/** Normalised innovation squared: chi-squared with 2 degrees of freedom when the filter is honest. */
const surprise = (y, S) => {
  const Si = inv2(S)
  return y[0] * (Si[0][0] * y[0] + Si[0][1] * y[1]) + y[1] * (Si[1][0] * y[0] + Si[1][1] * y[1])
}
const CHI2_999 = 13.8

/**
 * Runs a filter step and, when the reading is a 1-in-1000 surprise, repeats it
 * with inflated process noise: something outside the model (you) moved the pole.
 */
export function guarded(step, belief, u, z, Q, R, f) {
  const out = step(belief, u, z, Q, R, f)
  if (out.nis < CHI2_999) return { ...out, surprised: false }
  return { ...step(belief, u, z, add(Q, diag([1e-3, 0.3, 1e-3, 0.3])), R, f), surprised: true }
}

/** Extended Kalman filter: propagate through the model, covariance through its Jacobian. */
export function ekf(belief, u, z, Q, R, f = model) {
  const step = (x) => f(x, u)
  const xp = step(belief.x)
  const F = jacobian(step, belief.x)
  const Pp = add(mul(mul(F, belief.P), T(F)), Q)
  const S = add(mul(mul(H, Pp), T(H)), R)
  const K = mul(mul(Pp, T(H)), inv2(S))
  const y = innovation(z, xp[0], xp[2])
  const IKH = add(eye(4), mul(K, H), -1)
  return {
    x: xp.map((v, i) => v + K[i][0] * y[0] + K[i][1] * y[1]),
    // Joseph form keeps P symmetric and positive definite.
    P: symmetrise(add(mul(mul(IKH, Pp), T(IKH)), mul(mul(K, R), T(K)))),
    nis: surprise(y, S),
  }
}

/** Unscented Kalman filter: 2n + 1 sigma points through the nonlinear model (κ = 3 − n). */
export function ukf(belief, u, z, Q, R, f = model) {
  const n = 4
  const lambda = 3 - n
  const L = cholesky(scale(belief.P, n + lambda))
  if (!L) return ekf(belief, u, z, Q, R, f)
  const sigma = [belief.x]
  for (let c = 0; c < n; c++) {
    sigma.push(belief.x.map((v, r) => v + L[r][c]))
    sigma.push(belief.x.map((v, r) => v - L[r][c]))
  }
  const w = (i) => (i === 0 ? lambda / (n + lambda) : 1 / (2 * (n + lambda)))
  // α = 1, β = 2 adds 2 to the centre covariance weight.
  const wc = (i) => (i === 0 ? w(0) + 2 : w(i))
  const pred = sigma.map((s) => f(s, u))
  const xp = [0, 1, 2, 3].map((j) => pred.reduce((s, p, i) => s + w(i) * p[j], 0))
  let Pp = Q
  pred.forEach((p, i) => {
    const d = p.map((v, j) => [v - xp[j]])
    Pp = add(Pp, mul(d, T(d)), wc(i))
  })
  // The measurement is linear, so its moments follow from Pp exactly.
  const S = add(mul(mul(H, Pp), T(H)), R)
  const K = mul(mul(Pp, T(H)), inv2(S))
  const y = innovation(z, xp[0], xp[2])
  return {
    x: xp.map((v, i) => v + K[i][0] * y[0] + K[i][1] * y[1]),
    P: symmetrise(add(Pp, mul(mul(K, S), T(K)), -1)),
    nis: surprise(y, S),
  }
}

export function initialParticles(n, rng) {
  const sd = [0.1, 0.2, 0.3, 0.3]
  const pts = sd.map((s) => Float64Array.from({ length: n }, () => s * rng.normal()))
  return { pts, w: new Float64Array(n).fill(1 / n), neff: n, x: [0, 0, 0, 0], resampled: false }
}

/** Resizes a cloud by drawing from it, so changing N does not forget the belief. */
export function resizeParticles(cloud, n, rng) {
  if (cloud.w.length === n) return cloud
  const idx = systematic(cloud.w, n, rng)
  return {
    ...cloud,
    pts: cloud.pts.map((c) => Float64Array.from(idx, (i) => c[i])),
    w: new Float64Array(n).fill(1 / n),
  }
}

/** Systematic resampling: indices drawn in proportion to the weights. */
export function systematic(w, n, rng) {
  const idx = new Int32Array(n)
  let c = w[0]
  let i = 0
  const start = rng.uniform() / n
  for (let k = 0; k < n; k++) {
    const u = start + k / n
    while (u > c && i < w.length - 1) c += w[++i]
    idx[k] = i
  }
  return idx
}

function cloudSurprise(cloud, pts, z, sigmaS) {
  let d2 = 0
  for (const [j, k, s] of [[0, 0, sigmaS / 2], [2, 1, sigmaS]]) {
    let m = 0
    let v = 0
    for (let i = 0; i < cloud.w.length; i++) m += cloud.w[i] * pts[j][i]
    for (let i = 0; i < cloud.w.length; i++) v += cloud.w[i] * (pts[j][i] - m) ** 2
    const y = k ? wrapAngle(z[1] - m) : z[0] - m
    d2 += (y * y) / (v + s * s)
  }
  return d2
}

function scatter(cloud, z, sigmaS, rng) {
  const n = cloud.w.length
  const th = cloud.x[2] + wrapAngle(z[1] - cloud.x[2])
  const mid = [z[0], cloud.x[1], th, cloud.x[3]]
  const sd = [sigmaS / 2, 0.6, sigmaS, 0.8]
  const pts = mid.map((m, j) => Float64Array.from({ length: n }, () => m + sd[j] * rng.normal()))
  return { pts, w: new Float64Array(n).fill(1 / n), neff: 1, x: mid, resampled: true, surprised: true }
}

/** Bootstrap particle filter with a likelihood in log space and N_eff-triggered resampling. */
export function particleFilter(cloud, u, z, sigmaP, sigmaS, rng, boosted = false) {
  const n = cloud.w.length
  // Roughening on the pose keeps copies apart after resampling.
  const rate = boosted ? Math.hypot(sigmaP, 0.8) : sigmaP
  const sd = [0.0015 + rate * 0.02, rate, 0.0015 + rate * 0.02, rate]
  const pts = sd.map(() => new Float64Array(n))
  const logw = new Float64Array(n)
  let best = -Infinity
  let fit = -Infinity
  for (let i = 0; i < n; i++) {
    const s = model([cloud.pts[0][i], cloud.pts[1][i], cloud.pts[2][i], cloud.pts[3][i]], u)
    for (let j = 0; j < 4; j++) pts[j][i] = s[j] + sd[j] * rng.normal()
    const dx = (z[0] - pts[0][i]) / (sigmaS / 2)
    const dt = wrapAngle(z[1] - pts[2][i]) / sigmaS
    const like = -0.5 * (dx * dx + dt * dt)
    if (like > fit) fit = like
    logw[i] = Math.log(cloud.w[i]) + like
    if (logw[i] > best) best = logw[i]
  }
  // Distance of the reading from the predicted cloud, in combined standard deviations.
  const z2 = cloudSurprise(cloud, pts, z, sigmaS)
  // Not one guess explains the reading (the "kidnapped robot"): scatter a new cloud around it.
  if (fit < -7) return scatter(cloud, z, sigmaS, rng)
  // A poor fit is a surprise: repeat the prediction with wider noise, as the Kalman filter does.
  if (!boosted && z2 > CHI2_999 * 0.5) return particleFilter(cloud, u, z, sigmaP, sigmaS, rng, true)
  const w = new Float64Array(n)
  let sum = 0
  for (let i = 0; i < n; i++) sum += w[i] = Math.exp(logw[i] - best)
  let sq = 0
  for (let i = 0; i < n; i++) {
    w[i] /= sum
    sq += w[i] * w[i]
  }
  const neff = 1 / sq
  const x = pts.map((c) => c.reduce((s, v, i) => s + v * w[i], 0))
  if (neff >= n / 2) return { pts, w, neff, x, resampled: false, surprised: boosted }
  const idx = systematic(w, n, rng)
  return {
    pts: pts.map((c) => Float64Array.from(idx, (i) => c[i])),
    w: new Float64Array(n).fill(1 / n),
    neff,
    x,
    resampled: true,
    surprised: boosted,
  }
}

/** Trace of the angle block etc. is unit-mixing, so the UI shows the 2σ angle bound. */
export const angleSigma = (P) => Math.sqrt(P[2][2])
export function weightedSigma(cloud, j) {
  let s = 0
  for (let i = 0; i < cloud.w.length; i++) s += cloud.w[i] * (cloud.pts[j][i] - cloud.x[j]) ** 2
  return Math.sqrt(s)
}
