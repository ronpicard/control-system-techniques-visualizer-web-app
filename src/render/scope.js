import { clamp } from '../sim/physics.js'
import { alpha, C, fit, MONO, niceStep } from './theme.js'

const DEG = 180 / Math.PI
const wrapDeg = (r) => {
  const d = (r * DEG) % 360
  return d > 180 ? d - 360 : d < -180 ? d + 360 : d
}
const angle = (extra = []) => ({
  key: 'angle', title: 'Angle', unit: '°', min: 6, digits: 1,
  series: [...extra.filter((s) => s.under), { name: 'true', colour: C.truth, get: (f) => wrapDeg(f.s[2]), width: 2 }, ...extra.filter((s) => !s.under)],
})
const force = {
  key: 'force', title: 'Force', unit: 'N', min: 20, digits: 0,
  series: [
    { name: 'motor', colour: C.motor, get: (f) => f.F, area: true },
    { name: 'shove', colour: C.shove, get: (f) => f.d || null, area: true },
  ],
}
const cart = {
  key: 'cart', title: 'Cart', unit: 'm', min: 0.4, digits: 2, centre: false,
  series: [
    { name: 'target', colour: C.target, get: (f) => f.ref, dash: [5, 4] },
    { name: 'cart', colour: C.truth, get: (f) => f.s[0], width: 2, main: true },
  ],
}
const measured = { name: 'sensor', colour: C.measured, get: (f) => (f.est?.z ? wrapDeg(f.est.z[1]) : null), dots: true, under: true }
const estimate = { name: 'estimate', colour: C.estimate, get: (f) => (f.est ? wrapDeg(f.est.x[2]) : null) }
const error = (sigma) => ({
  key: 'error', title: 'Estimate error', unit: '°', min: 2, digits: 2,
  band: (f) => (f.est ? 2 * DEG * sigma(f.est) : null),
  series: [{ name: 'error', colour: C.shove, get: (f) => (f.est ? wrapDeg(f.s[2] - f.est.x[2]) : null) }],
  note: 'band = 2σ the filter claims',
})
const cloudSigma = (e) => {
  let v = 0
  for (let i = 0; i < e.w.length; i++) v += e.w[i] * (e.pts[2][i] - e.x[2]) ** 2
  return Math.sqrt(v)
}

/** The strips each mode shows. All strips in a mode share one time axis. */
export const SCOPES = {
  pid: [angle(), force, cart, {
    key: 'terms', title: 'P, I, D terms', unit: 'N', min: 10, digits: 0,
    series: [
      { name: 'P', colour: C.motor, get: (f) => f.info.P },
      { name: 'I', colour: C.target, get: (f) => f.info.I },
      { name: 'D', colour: C.estimate, get: (f) => f.info.D },
    ],
  }],
  lqr: [angle(), force, cart, {
    key: 'cost', title: 'Running cost', unit: '', min: 1, digits: 2, floor: 0,
    series: [{ name: 'xᵀQx + RF²', colour: C.motor, get: (f) => f.info.cost, area: true }],
  }],
  kf: [angle([measured, estimate]), force, cart, error((e) => Math.sqrt(e.P[2][2]))],
  pf: [angle([measured, estimate]), force, cart, error(cloudSigma), {
    key: 'neff', title: 'N effective', unit: '', min: 50, digits: 0, floor: 0,
    series: [{ name: 'useful particles', colour: C.estimate, get: (f) => f.est?.neff, area: true }],
  }],
  bb: [angle(), force, cart, {
    key: 'surface', title: 'Sliding variable', unit: 'rad/s', min: 0.2, digits: 2,
    series: [{ name: 's', colour: C.estimate, get: (f) => f.info.surface }],
  }],
  mpc: [angle(), force, cart, {
    key: 'plancost', title: 'Best plan cost', unit: '', min: 1, digits: 2, floor: 0,
    series: [{ name: 'cost', colour: C.estimate, get: (f) => f.info.cost, area: true }],
  }],
  fz: [angle(), force, cart, {
    key: 'rules', title: 'Active rules', unit: '', min: 4, digits: 0, floor: 0,
    series: [{ name: 'firing', colour: C.estimate, get: (f) => f.info.rules, area: true, step: true }],
  }],
  di: [angle(), force, cart, {
    key: 'want', title: 'Demanded spin', unit: '°/s²', min: 50, digits: 0,
    series: [{ name: 'demand', colour: C.estimate, get: (f) => (f.info.want === undefined ? null : f.info.want * DEG) }],
  }],
  mrac: [
    angle([{ name: 'reference', colour: C.target, get: (f) => (f.info.ref === undefined ? null : f.info.ref * DEG), dash: [5, 4] }]),
    force, cart,
    {
      key: 'gains', title: 'Adaptive gains', unit: '', min: 40, digits: 0, floor: 0,
      series: [
        { name: 'Kp', colour: C.motor, get: (f) => f.info.kp, width: 2 },
        { name: 'Kr', colour: C.target, get: (f) => f.info.kr },
        { name: 'Kd', colour: C.estimate, get: (f) => f.info.kd },
      ],
    },
    { key: 'track', title: 'Tracking error', unit: '°', min: 3, digits: 2, series: [{ name: 'θ − θm', colour: C.shove, get: (f) => (f.info.e === undefined ? null : f.info.e * DEG) }] },
  ],
  manual: [angle(), force, cart],
}
export const WINDOW = 8 // seconds on the time axis
export const GUTTER = 44
/** The trace fills from the left, then scrolls once the window is full. */
export const windowStart = (now) => Math.max(0, now - WINDOW)

const LADDER = [1, 1.5, 2, 3, 4, 5, 6, 8, 10]
export function niceCeil(v) {
  const p = 10 ** Math.floor(Math.log10(v))
  return (LADDER.find((k) => k * p >= v - 1e-12) || 10) * p
}

/** One strip chart. Keeps its own range so the scale grows at once and shrinks calmly. */
export class ScopeView {
  constructor(canvas, spec) {
    this.canvas = canvas
    this.spec = spec
    this.w = 1
    this.h = 1
    this.range = null
    this.hold = 0
  }
  resize(w, h) {
    this.w = w
    this.h = h
  }

  scale(history, i0, i1, dt) {
    const { spec } = this
    let lo = Infinity
    let hi = -Infinity
    for (let i = i0; i <= i1; i++) {
      for (const s of spec.series) {
        const v = s.get(history[i])
        if (v === null || v === undefined || !Number.isFinite(v)) continue
        if (v < lo) lo = v
        if (v > hi) hi = v
      }
    }
    if (lo > hi) lo = hi = 0
    let want
    if (spec.floor === 0) want = [0, niceCeil(Math.max(hi * 1.08, spec.min))]
    else if (spec.centre === false) {
      const step = niceStep(Math.max(hi - lo, spec.min * 2), 3)
      want = [Math.floor((lo - 0.05) / step) * step, Math.ceil((hi + 0.05) / step) * step]
    } else {
      const m = niceCeil(Math.max(Math.abs(lo), Math.abs(hi), spec.min) * 1.05)
      want = [-m, m]
    }
    if (!this.range) this.range = want
    const grow = want[0] < this.range[0] || want[1] > this.range[1]
    const same = want[0] === this.range[0] && want[1] === this.range[1]
    this.hold = same || grow ? 0 : this.hold + dt
    if (grow || this.hold > 0.8) {
      this.range = grow && spec.centre === false ? [Math.min(want[0], this.range[0]), Math.max(want[1], this.range[1])] : want
      this.hold = 0
    }
    // The drawn range glides to the new one.
    if (!this.shown) this.shown = [...this.range]
    const k = 1 - Math.exp(-dt * 10)
    this.shown[0] += (this.range[0] - this.shown[0]) * k
    this.shown[1] += (this.range[1] - this.shown[1]) * k
  }

  draw({ history, end, now, dt, hover, last }) {
    const c = fit(this.canvas, this.w, this.h)
    if (!c) return
    const { w, h, spec } = this
    const bottom = last ? h - 18 : h - 3
    const top = 5
    const left = GUTTER
    const right = w - 8
    const t0 = windowStart(now)
    let i0 = end
    while (i0 > 0 && history[i0 - 1].t >= t0) i0--
    this.scale(history, i0, end, dt)
    const [lo, hi] = this.shown
    const X = (t) => left + ((t - t0) / WINDOW) * (right - left)
    const Y = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top)
    c.clearRect(0, 0, w, h)
    // Grid, attached to absolute time so it scrolls with the data.
    c.lineWidth = 1
    c.font = `11px ${MONO}`
    c.textBaseline = 'alphabetic'
    c.textAlign = 'center'
    for (let t = Math.ceil(t0); t <= t0 + WINDOW; t++) {
      const x = Math.round(X(t)) + 0.5
      c.strokeStyle = C.grid
      c.beginPath()
      c.moveTo(x, top)
      c.lineTo(x, bottom)
      c.stroke()
      if (last && t >= 0 && (w > 420 || t % 2 === 0) && x > left + 10 && x < right - 12) {
        c.fillStyle = C.muted
        c.fillText(`${t} s`, x, h - 4)
      }
    }
    c.textAlign = 'right'
    c.textBaseline = 'middle'
    const ticks = spec.floor === 0 ? [this.range[0], this.range[1]] : spec.centre === false ? [this.range[0], this.range[1]] : [-this.range[1], 0, this.range[1]]
    for (const v of ticks) {
      const y = clamp(Math.round(Y(v)) + 0.5, top + 0.5, bottom + 0.5)
      c.strokeStyle = v === 0 ? C.gridStrong : C.grid
      c.beginPath()
      c.moveTo(left, y)
      c.lineTo(right, y)
      c.stroke()
      c.fillStyle = C.muted
      c.fillText(label(v), left - 6, clamp(y, top + 5, bottom - 5))
    }
    c.save()
    c.beginPath()
    c.rect(left, 0, right - left + 5, h)
    c.clip()
    if (spec.band) {
      c.fillStyle = alpha(C.estimate, 0.16)
      c.beginPath()
      let started = false
      for (let i = i0; i <= end; i++) {
        const b = spec.band(history[i])
        if (b === null) continue
        c[started ? 'lineTo' : 'moveTo'](X(history[i].t), Y(b))
        started = true
      }
      for (let i = end; i >= i0; i--) {
        const b = spec.band(history[i])
        if (b !== null) c.lineTo(X(history[i].t), Y(-b))
      }
      c.fill()
    }
    for (const s of spec.series) this.series(c, s, history, i0, end, X, Y, clamp(0, lo, hi))
    c.restore()
    if (hover !== null) {
      const x = left + hover * (right - left)
      c.strokeStyle = alpha(C.text, 0.5)
      c.beginPath()
      c.moveTo(x, top)
      c.lineTo(x, bottom)
      c.stroke()
    }
  }

  series(c, s, history, i0, end, X, Y, zero) {
    if (s.dots) {
      c.fillStyle = alpha(s.colour, 0.6)
      for (let i = i0; i <= end; i++) {
        const v = s.get(history[i])
        if (v !== null) c.fillRect(X(history[i].t) - 1, Y(v) - 1, 2, 2)
      }
      return
    }
    c.lineWidth = s.width || 1.6
    c.strokeStyle = s.colour
    c.lineJoin = 'round'
    c.setLineDash(s.dash || [])
    let open = false
    let first = 0
    let prev = null
    let x = 0
    const close = () => {
      if (!open) return
      c.stroke()
      if (s.area) {
        c.lineTo(x, Y(zero))
        c.lineTo(first, Y(zero))
        c.fillStyle = alpha(s.colour, 0.16)
        c.fill()
      }
      open = false
    }
    for (let i = i0; i <= end; i++) {
      const v = s.get(history[i])
      if (v === null || v === undefined || !Number.isFinite(v)) {
        close()
        prev = null
        continue
      }
      // Break the line when an angle wraps from +180 to −180.
      if (prev !== null && Math.abs(v - prev) > 300) close()
      x = X(history[i].t)
      if (!open) {
        c.beginPath()
        c.moveTo(x, Y(v))
        first = x
        open = true
      } else {
        if (s.step) c.lineTo(x, Y(prev))
        c.lineTo(x, Y(v))
      }
      prev = v
    }
    close()
    c.setLineDash([])
  }
}
const label = (v) => {
  const a = Math.abs(v)
  const t = a >= 1000 ? `${+(a / 1000).toFixed(1)}k` : String(+a.toFixed(a < 1 ? 2 : 1))
  return a < 1e-9 ? '0' : v < 0 ? `−${t}` : t
}
