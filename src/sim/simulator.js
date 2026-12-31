import { CONTROLLERS, swingUp } from './controllers.js'
import {
  ekf, guarded, initialBelief, initialParticles, measurementNoise, particleFilter, processNoise, resizeParticles, ukf,
} from './estimators.js'
import { defaults } from './modes.js'
import { clamp, NOMINAL, PHYSICS_DT, rk4, SUBSTEPS, TICK, wrapAngle } from './physics.js'
import { createRng } from './rng.js'

export const START_ANGLE = 0.2
export const HISTORY = 900 // 15 s of ticks
const PUSH_MIN = 0.14
const PUSH_MAX = 0.35
const TARGET_SPEED = 1.6

/**
 * The lab. Advances in fixed 1/60 s control ticks, each made of four 1/240 s
 * RK4 physics steps, whatever the display refresh rate. Every tick produces an
 * immutable frame, so stepping back is just picking up an older frame.
 */
export class Simulator {
  constructor(mode = 'lqr', { seed = 7, params, assist = true } = {}) {
    this.seed = seed
    this.plant = { ...NOMINAL }
    this.filter = 'ekf'
    this.assist = assist
    this.target = 0
    this.push = 0
    this.grab = null // { x, y } world position of the finger pulling on the bob
    this.setMode(mode, params)
  }

  setMode(mode, params) {
    this.mode = mode
    this.ctrl = CONTROLLERS[mode] || CONTROLLERS.manual
    this.params = params || defaults(mode)
    this.reset()
  }

  reset(angle = this.mode === 'manual' ? 0.05 : START_ANGLE) {
    this.rng = createRng(this.seed)
    this.push = 0
    this.pushTime = 0
    this.grab = null
    this.ref = this.target
    const s = [this.target, 0, angle, 0]
    let est = null
    if (this.mode === 'kf') est = { ...initialBelief(), z: null }
    if (this.mode === 'pf') est = { ...initialParticles(this.params.np, this.rng), z: null }
    if (est) {
      // The filters start with a wrong guess (upright) unless the pole starts far away.
      const guess = Math.abs(angle) > 1 ? angle : 0
      est.x = [this.target, 0, guess, 0]
      if (est.pts) {
        est.pts[0] = est.pts[0].map((v) => v + this.target)
        est.pts[2] = est.pts[2].map((v) => v + guess)
      }
    }
    this.frame = {
      t: 0, s, prev: s, F: 0, d: 0, ref: this.ref, est, mem: this.ctrl.init([0, 0, angle, 0]), info: {},
      phase: 'control', upright: 0, settled: false, settleTime: null, calm: 0, disturbedAt: 0, noise: this.rng.save(),
    }
    this.history = [this.frame]
  }

  get time() {
    return this.frame.t
  }

  /** Starts a shove on the cart: a longer press is a bigger shove, up to 0.35 s.
   * In manual mode it is the motor and lasts as long as you hold. dir is −1, 0 or 1. */
  setPush(dir) {
    if (dir && dir !== this.push) this.pushTime = 0
    if (!dir && this.push && this.pushTime < PUSH_MIN) {
      this.pushRelease = true // let a quick tap finish its minimum shove
      return
    }
    this.pushRelease = false
    this.push = dir
  }

  pushForce() {
    if (!this.push) return 0
    return this.push * Math.min((this.mode === 'manual' ? 12 : 28) + 60 * this.pushTime, this.mode === 'manual' ? 50 : 40)
  }

  /** Spring between the finger and the bob, capped so a wild drag cannot explode. */
  grabForce(s) {
    if (!this.grab) return [0, 0]
    const { l } = this.plant
    const bx = s[0] + l * Math.sin(s[2])
    const by = l * Math.cos(s[2])
    const vx = s[1] + l * Math.cos(s[2]) * s[3]
    const vy = -l * Math.sin(s[2]) * s[3]
    let fx = 160 * (this.grab.x - bx) - 14 * vx
    let fy = 160 * (this.grab.y - by) - 14 * vy
    const f = Math.hypot(fx, fy)
    if (f > 90) {
      fx *= 90 / f
      fy *= 90 / f
    }
    return [fx, fy]
  }

  sense(f, z) {
    const p = this.params
    const R = p.sn
    // The filter knows the motor force it commanded, not your shoves.
    if (this.mode === 'kf') {
      const step = this.filter === 'ukf' ? ukf : ekf
      const m = { ...NOMINAL, b: this.plant.b }
      return { ...guarded(step, f.est, f.F, z, processNoise(p.pn), measurementNoise(R), (x, u) => rk4(x, u, m, TICK)), z }
    }
    const cloud = resizeParticles(f.est, p.np, this.rng)
    return { ...particleFilter(cloud, f.F, z, p.pn, R, this.rng), z }
  }

  tick() {
    const f = this.frame
    const p = this.params
    const ctx = { dt: TICK, rng: this.rng, b: this.plant.b }
    this.ref += clamp(this.target - this.ref, -TARGET_SPEED * TICK, TARGET_SPEED * TICK)
    let est = f.est
    if (est && f.t > 0) {
      const n = this.rng
      est = this.sense(f, [f.s[0] + (p.sn / 2) * n.normal(), f.s[2] + p.sn * n.normal()])
    }
    const seen = est ? est.x : f.s
    const view = (s) => [s[0] - this.ref, s[1], wrapAngle(s[2]), s[3]]
    let v = view(seen)

    let { phase, mem } = f
    const auto = this.mode !== 'manual' && this.assist
    if (auto) {
      const lean = Math.abs(v[2])
      if (phase === 'control' && lean > 1.25) phase = 'swing'
      else if (phase === 'swing' && lean < 0.42 && Math.abs(v[3]) < 3.2) {
        phase = 'control'
        mem = this.ctrl.init(v)
      }
    } else phase = 'control'

    let s = f.s
    let F = 0
    let info = f.info
    let out = null
    let dist = 0
    for (let k = 0; k < SUBSTEPS; k++) {
      if (k === 0 || (this.ctrl.rate === 4 && phase === 'control')) {
        if (k > 0) v = view(s)
        if (phase === 'swing') F = swingUp(v, ctx)
        else {
          out = this.ctrl.step(mem, v, p, k > 0 || this.ctrl.rate === 4 ? { ...ctx, dt: PHYSICS_DT } : ctx)
          F = out.F
          mem = out.mem
          info = out.info
        }
      }
      const shove = this.pushForce()
      if (this.push) this.pushTime += PHYSICS_DT
      const [gx, gy] = this.grabForce(s)
      dist = shove
      if (this.mode === 'manual') {
        F = shove
        dist = 0
      }
      s = rk4(s, F + dist, this.plant, PHYSICS_DT, gx, gy)
    }
    if (this.push && ((this.pushRelease && this.pushTime >= PUSH_MIN) || (this.mode !== 'manual' && this.pushTime >= PUSH_MAX))) {
      this.push = 0
      this.pushRelease = false
    }

    const t = f.t + TICK
    const th = wrapAngle(s[2])
    const disturbed = dist !== 0 || this.grab !== null
    const still = Math.abs(th) < 0.035 && Math.abs(s[3]) < 0.15 && (this.mode === 'pid' && !p.pull || Math.abs(s[0] - this.target) < 0.12)
    const calm = still ? f.calm + TICK : 0
    const noisy = est !== null || this.mode === 'bb'
    const settledNow = noisy ? Math.abs(th) < 0.12 && Math.abs(s[0] - this.target) < 0.3 : still
    const calmTime = settledNow ? f.calm + TICK : 0
    const disturbedAt = disturbed || (f.target !== undefined && f.target !== this.target) ? t : f.disturbedAt
    const settled = calmTime > 0.6 && !disturbed
    this.frame = {
      t, s, prev: f.s, F, d: dist, ref: this.ref, target: this.target, est, mem, info, phase,
      grabbed: this.grab,
      upright: Math.abs(th) < Math.PI / 4 ? f.upright + TICK : 0,
      calm: noisy ? calmTime : calm,
      settled,
      settleTime: settled ? (f.settled ? f.settleTime : t - calmTime - disturbedAt) : null,
      disturbedAt,
      noise: this.rng.save(),
    }
    this.history.push(this.frame)
    if (this.history.length > HISTORY) this.history.shift()
    // MPC keeps every rejected future. Hold on to one second of them, not fifteen.
    const old = this.history[this.history.length - 60]
    if (old?.info.candidates) old.info = { ...old.info, candidates: null }
    return this.frame
  }

  /** Rewinds the lab by n ticks. The future is discarded, so play resumes from there. */
  stepBack(n = 1) {
    const keep = Math.max(1, this.history.length - n)
    this.history.length = keep
    this.frame = this.history[keep - 1]
    this.ref = this.frame.ref
    this.rng.restore(this.frame.noise) // the same noise again, so replay is exact
    this.push = 0
    this.grab = null
    return this.frame
  }
}
