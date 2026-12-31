/**
 * Nonlinear cart-pole. State s = [x, v, θ, ω], θ = 0 upright, positive to the right.
 *
 *   (M + m)·ẍ + b·ẋ = F + m·l·(θ̇²·sin θ − θ̈·cos θ)
 *   l·θ̈ = g·sin θ − ẍ·cos θ
 *
 * The bob is a point mass on a massless rod. `fx`, `fy` is an optional external
 * force on the bob (the user's finger), `F` acts on the cart.
 */
export const G = 9.81
export const NOMINAL = Object.freeze({ M: 2, m: 1, l: 1.5, b: 1.5 })
export const PHYSICS_DT = 1 / 240
export const TICK = 1 / 60
export const SUBSTEPS = 4

export const wrapAngle = (a) => {
  const t = (a + Math.PI) % (2 * Math.PI)
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI
}
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

/** Accelerations [ẍ, θ̈] of the full nonlinear model. */
export function accel(v, th, w, F, p, fx = 0, fy = 0) {
  const sn = Math.sin(th)
  const cs = Math.cos(th)
  const total = p.M + p.m
  const bob = (fx * cs - fy * sn) / p.m // tangential push on the bob, per unit mass
  const drive = F + fx - p.b * v + p.m * p.l * w * w * sn
  const tangential = G * sn + bob
  const thdd = (total * tangential - cs * drive) / (p.l * (total - p.m * cs * cs))
  const xdd = (drive - p.m * p.l * thdd * cs) / total
  return [xdd, thdd]
}

/** One classical fourth-order Runge–Kutta step with the force held constant. */
export function rk4(s, F, p, dt, fx = 0, fy = 0) {
  const [x, v, th, w] = s
  const h = dt / 2
  const a = accel(v, th, w, F, p, fx, fy)
  const v2 = v + h * a[0]
  const w2 = w + h * a[1]
  const b = accel(v2, th + h * w, w2, F, p, fx, fy)
  const v3 = v + h * b[0]
  const w3 = w + h * b[1]
  const c = accel(v3, th + h * w2, w3, F, p, fx, fy)
  const v4 = v + dt * c[0]
  const w4 = w + dt * c[1]
  const d = accel(v4, th + dt * w3, w4, F, p, fx, fy)
  const k = dt / 6
  return [
    x + k * (v + 2 * v2 + 2 * v3 + v4),
    v + k * (a[0] + 2 * b[0] + 2 * c[0] + d[0]),
    th + k * (w + 2 * w2 + 2 * w3 + w4),
    w + k * (a[1] + 2 * b[1] + 2 * c[1] + d[1]),
  ]
}

/** Total mechanical energy, zero when the pendulum rests upright. */
export function energy(s, p) {
  const [, v, th, w] = s
  const bx = v + p.l * w * Math.cos(th)
  const by = -p.l * w * Math.sin(th)
  return 0.5 * p.M * v * v + 0.5 * p.m * (bx * bx + by * by) + p.m * G * p.l * (Math.cos(th) - 1)
}

/** Jacobians of the model at the upright equilibrium: ẋ = A·x + B·F. */
export function linearise(p) {
  const { M, m, l, b } = p
  return {
    A: [
      [0, 1, 0, 0],
      [0, -b / M, (-m * G) / M, 0],
      [0, 0, 0, 1],
      [0, b / (M * l), ((M + m) * G) / (M * l), 0],
    ],
    B: [0, 1 / M, 0, -1 / (M * l)],
  }
}
