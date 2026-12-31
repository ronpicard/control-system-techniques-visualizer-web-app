import { FUZZY_LABELS, FUZZY_RULES, memberships, MPC_DT } from '../sim/controllers.js'
import { accel, clamp, wrapAngle } from '../sim/physics.js'
import { niceCeil } from './scope.js'
import { alpha, C, fit, MONO, niceStep, SANS } from './theme.js'

const TAU = Math.PI * 2
const DEG = 180 / Math.PI
const text = (c, s, x, y, { colour = C.muted, align = 'left', base = 'middle', font = `11px ${MONO}` } = {}) => {
  c.fillStyle = colour
  c.font = font
  c.textAlign = align
  c.textBaseline = base
  c.fillText(s, x, y)
}
const line = (c, x1, y1, x2, y2, colour, width = 1) => {
  c.strokeStyle = colour
  c.lineWidth = width
  c.beginPath()
  c.moveTo(x1, y1)
  c.lineTo(x2, y2)
  c.stroke()
}
const num = (v) => (Math.abs(v) < 1e-9 ? '0' : `${v < 0 ? '−' : ''}${+Math.abs(v).toFixed(2)}`)

/** s-plane. Stable poles are gold crosses, unstable ones coral crosses in a ring. */
export function drawPoles(canvas, w, h, poles) {
  const c = fit(canvas, w, h)
  if (!c) return
  c.clearRect(0, 0, w, h)
  const L = 8
  const R = w - 10
  const T = 8
  const B = h - 20
  const reMin = Math.max(-60, Math.min(-6, ...poles.map((p) => p.re * 1.15)))
  const reMax = Math.max(1.5, ...poles.map((p) => p.re * 1.3), -reMin * 0.16)
  const X = (v) => L + ((v - reMin) / (reMax - reMin)) * (R - L)
  const imMax = Math.max(4, ...poles.map((p) => Math.abs(p.im) * 1.25))
  const mid = (T + B) / 2
  const Y = (v) => mid - (v / imMax) * ((B - T) / 2)
  c.fillStyle = alpha(C.estimate, 0.05)
  c.fillRect(L, T, X(0) - L, B - T)
  c.fillStyle = alpha(C.shove, 0.07)
  c.fillRect(X(0), T, R - X(0), B - T)
  const sx = niceStep(reMax - reMin, 5)
  for (let v = Math.ceil(reMin / sx) * sx; v <= reMax; v += sx) {
    line(c, X(v), T, X(v), B, C.grid)
    text(c, num(v), X(v), h - 8, { align: 'center' })
  }
  const sy = niceStep(imMax * 2, 4)
  for (let v = -Math.floor(imMax / sy) * sy; v <= imMax; v += sy) {
    line(c, L, Y(v), R, Y(v), C.grid)
    if (Math.abs(v) > 1e-9 && Y(v) > T + 26) text(c, `${num(v)}j`, L + 3, Y(v) - 7)
  }
  line(c, L, mid, R, mid, C.gridStrong)
  line(c, X(0), T, X(0), B, '#5a6070', 1.5)
  text(c, 'decays', L + 4, T + 8, { colour: C.estimate, font: `600 11px ${SANS}` })
  text(c, 'grows', R - 4, T + 8, { colour: C.shove, align: 'right', font: `600 11px ${SANS}` })
  for (const p of poles) {
    const bad = p.re > 1e-6
    const x = clamp(X(p.re), L + 6, R - 6)
    const y = Y(p.im)
    const col = bad ? C.shove : C.motor
    line(c, x - 5, y - 5, x + 5, y + 5, col, 2.2)
    line(c, x + 5, y - 5, x - 5, y + 5, col, 2.2)
    if (bad) {
      c.beginPath()
      c.arc(x, y, 10, 0, TAU)
      c.stroke()
    }
  }
}

/** Magnitude over phase on one frequency axis, with the crossover and phase margin marked. */
export function drawBode(canvas, w, h, b) {
  const c = fit(canvas, w, h)
  if (!c) return
  c.clearRect(0, 0, w, h)
  const L = 40
  const R = w - 10
  const gap = 14
  const B = h - 20
  const H1 = Math.round((B - gap) * 0.52)
  const lo = Math.log10(b.pts[0].w)
  const hi = Math.log10(b.pts[b.pts.length - 1].w)
  const X = (wr) => L + ((Math.log10(wr) - lo) / (hi - lo)) * (R - L)
  const range = (k, step, inc) => {
    const v = [...b.pts.map((p) => p[k]), ...inc]
    return [Math.floor(Math.min(...v) / step) * step, Math.ceil(Math.max(...v) / step) * step]
  }
  const mag = range('db', 20, [0])
  mag[0] = Math.max(mag[0], -80)
  mag[1] = Math.min(mag[1], 80)
  const ph = range('ph', 90, [-180])
  const panes = [
    { k: 'db', T: 6, B: H1, r: mag, ref: 0, step: mag[1] - mag[0] > 100 ? 40 : 20, col: C.motor, unit: 'dB' },
    { k: 'ph', T: H1 + gap, B, r: ph, ref: -180, step: ph[1] - ph[0] > 300 ? 180 : 90, col: C.target, unit: '°' },
  ]
  for (let d = lo; d <= hi; d++) {
    for (let m = 1; m < 10; m++) {
      const wr = 10 ** d * m
      if (wr > 10 ** hi * 1.001) break
      for (const p of panes) line(c, X(wr), p.T, X(wr), p.B, m === 1 ? C.gridStrong : C.grid)
    }
    const name = String(+(10 ** d).toFixed(2))
    if (d === hi) text(c, `${name} rad/s`, R, h - 8, { align: 'right' })
    else text(c, name, Math.max(X(10 ** d), L + 6), h - 8, { align: 'center' })
  }
  for (const p of panes) {
    const Y = (v) => p.B - ((v - p.r[0]) / (p.r[1] - p.r[0])) * (p.B - p.T)
    p.Y = Y
    for (let v = Math.ceil(p.r[0] / p.step) * p.step; v <= p.r[1]; v += p.step) {
      line(c, L, Y(v), R, Y(v), C.grid)
      text(c, num(v), L - 5, clamp(Y(v), p.T + 5, p.B - 4), { align: 'right' })
    }
    c.setLineDash([4, 3])
    line(c, L, Y(p.ref), R, Y(p.ref), '#6b7280')
    c.setLineDash([])
    c.save()
    c.beginPath()
    c.rect(L, p.T, R - L, p.B - p.T)
    c.clip()
    c.strokeStyle = p.col
    c.lineWidth = 2
    c.beginPath()
    b.pts.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](X(q.w), Y(q[p.k])))
    c.stroke()
    c.restore()
  }
  text(c, 'dB', L + 5, panes[0].T + 7, { colour: C.motor, font: `600 11px ${SANS}` })
  text(c, 'phase °', L + 5, panes[1].B - 9, { colour: C.target, font: `600 11px ${SANS}` })
  const m = b.margins
  if (m?.wc && m.wc >= 10 ** lo && m.wc <= 10 ** hi) {
    const x = X(m.wc)
    c.setLineDash([2, 3])
    line(c, x, panes[0].T, x, B, alpha(C.estimate, 0.8))
    c.setLineDash([])
    c.fillStyle = C.estimate
    c.beginPath()
    c.arc(x, panes[0].Y(0), 4, 0, TAU)
    c.fill()
    const near = b.pts.reduce((a, q) => (Math.abs(q.w - m.wc) < Math.abs(a.w - m.wc) ? q : a))
    const y1 = panes[1].Y(near.ph)
    // The nearest odd multiple of 180° is the critical phase.
    const crit = -180 + 360 * Math.round((near.ph + 180) / 360)
    line(c, x, y1, x, panes[1].Y(crit), C.estimate, 4)
    const left = x > R - 62
    text(c, `PM ${m.pm.toFixed(0)}°`, x + (left ? -8 : 8), (y1 + panes[1].Y(crit)) / 2, { colour: C.estimate, align: left ? 'right' : 'left', font: `600 12px ${MONO}` })
  }
}

/** Lean against swing rate: the last few seconds as a comet, over what gravity alone would do. */
export class PhaseView {
  draw(canvas, w, h, { history, end, mode, params, plant, dt }) {
    const c = fit(canvas, w, h)
    if (!c) return
    c.clearRect(0, 0, w, h)
    const L = 34
    const R = w - 6
    const T = 6
    const B = h - 20
    const from = Math.max(0, end - 420)
    let mx = 0.12
    let my = 0.5
    for (let i = from; i <= end; i++) {
      mx = Math.max(mx, Math.abs(wrapAngle(history[i].s[2])))
      my = Math.max(my, Math.abs(history[i].s[3]))
    }
    const k = this.mx ? 1 - Math.exp(-dt * 14) : 1
    this.mx = (this.mx || 0) + (niceCeil(mx * 1.1 * DEG) / DEG - (this.mx || 0)) * k
    this.my = (this.my || 0) + (niceCeil(my * 1.1) - (this.my || 0)) * k
    const X = (v) => (L + R) / 2 + (v / this.mx) * ((R - L) / 2)
    const Y = (v) => (T + B) / 2 - (v / this.my) * ((B - T) / 2)
    // Uncontrolled flow
    c.lineWidth = 1
    c.strokeStyle = 'rgba(150,165,195,.3)'
    c.beginPath()
    for (let i = 0; i < 11; i++) {
      for (let j = 0; j < 7; j++) {
        const th = ((i - 5) / 5.4) * this.mx
        const om = ((3 - j) / 3.4) * this.my
        const thdd = accel(0, th, om, 0, plant, 0, 0)[1]
        let dx = (om / this.mx) * (R - L)
        let dy = (-thdd / this.my) * (B - T)
        const n = Math.hypot(dx, dy) || 1
        dx *= 7 / n
        dy *= 7 / n
        const x = X(th)
        const y = Y(om)
        c.moveTo(x - dx, y - dy)
        c.lineTo(x + dx, y + dy)
        const a = Math.atan2(dy, dx)
        c.moveTo(x + dx - 4 * Math.cos(a - 0.5), y + dy - 4 * Math.sin(a - 0.5))
        c.lineTo(x + dx, y + dy)
        c.lineTo(x + dx - 4 * Math.cos(a + 0.5), y + dy - 4 * Math.sin(a + 0.5))
      }
    }
    c.stroke()
    line(c, L, Y(0), R, Y(0), C.gridStrong)
    line(c, X(0), T, X(0), B, C.gridStrong)
    c.save()
    c.beginPath()
    c.rect(L, T, R - L, B - T)
    c.clip()
    const f = history[end]
    if (mode === 'bb' && params.lambda) {
      const lean = f.info.lean || 0
      line(c, X(-this.mx), Y(params.lambda * (this.mx + lean)), X(this.mx), Y(-params.lambda * (this.mx - lean)), C.estimate, 1.6)
      const ly = clamp(Y(params.lambda * this.mx * 0.55), T + 10, B - 10)
      text(c, 's = 0', X(-this.mx * 0.55) + 8, ly, { colour: C.estimate, font: `600 11px ${MONO}` })
    }
    c.lineCap = 'round'
    for (let i = from + 1; i <= end; i++) {
      const p = history[i - 1].s
      const q = history[i].s
      const a = wrapAngle(p[2])
      const b = wrapAngle(q[2])
      if (Math.abs(a - b) > 3) continue
      const t = (i - from) / (end - from)
      line(c, X(a), Y(p[3]), X(b), Y(q[3]), alpha(C.motor, 0.08 + 0.85 * t * t), 1 + 1.4 * t)
    }
    c.fillStyle = C.text
    c.beginPath()
    c.arc(X(wrapAngle(f.s[2])), Y(f.s[3]), 4.5, 0, TAU)
    c.fill()
    c.restore()
    axes(c, L, R, T, B, h, this.mx, this.my)
  }
}
function axes(c, L, R, T, B, h, mx, my) {
  text(c, `−${+(mx * DEG).toFixed(0)}°`, L, h - 8)
  text(c, 'lean θ', (L + R) / 2, h - 8, { align: 'center', font: `11px ${SANS}` })
  text(c, `${+(mx * DEG).toFixed(0)}°`, R, h - 8, { align: 'right' })
  text(c, num(+my.toFixed(1)), L - 4, T + 6, { align: 'right' })
  text(c, num(-my.toFixed(1)), L - 4, B - 5, { align: 'right' })
  c.save()
  c.translate(11, (T + B) / 2)
  c.rotate(-Math.PI / 2)
  text(c, 'lean rate (rad/s)', 0, 0, { align: 'center', font: `11px ${SANS}` })
  c.restore()
}

/** Every particle in θ–θ̇ space; size and brightness are its weight. */
export class CloudView {
  draw(canvas, w, h, { frame, dt }) {
    const c = fit(canvas, w, h)
    if (!c || !frame.est?.pts) return
    c.clearRect(0, 0, w, h)
    const { pts, w: ws, x } = frame.est
    const L = 34
    const R = w - 6
    const T = 6
    const B = h - 20
    let sx = 0.05
    let sy = 0.2
    let max = 0
    for (let i = 0; i < ws.length; i++) {
      sx = Math.max(sx, Math.abs(wrapAngle(pts[2][i] - x[2])))
      sy = Math.max(sy, Math.abs(pts[3][i] - x[3]))
      max = Math.max(max, ws[i])
    }
    const k = this.sx ? 1 - Math.exp(-dt * 4) : 1
    this.sx = (this.sx || 0) + (sx * 1.15 - (this.sx || 0)) * k
    this.sy = (this.sy || 0) + (sy * 1.15 - (this.sy || 0)) * k
    this.cx = x[2]
    this.cy = x[3]
    const X = (v) => (L + R) / 2 + (wrapAngle(v - this.cx) / this.sx) * ((R - L) / 2)
    const Y = (v) => (T + B) / 2 - ((v - this.cy) / this.sy) * ((B - T) / 2)
    const gx = niceStep(this.sx * 2 * DEG, 4) / DEG
    for (let v = Math.ceil((this.cx - this.sx) / gx) * gx; v < this.cx + this.sx; v += gx) {
      line(c, X(v), T, X(v), B, C.grid)
      if (X(v) > L + 12 && X(v) < R - 12) text(c, `${num(+(v * DEG).toFixed(1))}°`, X(v), h - 8, { align: 'center' })
    }
    const gy = niceStep(this.sy * 2, 4)
    for (let v = Math.ceil((this.cy - this.sy) / gy) * gy; v < this.cy + this.sy; v += gy) {
      line(c, L, Y(v), R, Y(v), C.grid)
      if (Y(v) > T + 5 && Y(v) < B - 5) text(c, num(+v.toFixed(2)), L - 4, Y(v), { align: 'right' })
    }
    c.save()
    c.beginPath()
    c.rect(L, T, R - L, B - T)
    c.clip()
    c.fillStyle = C.estimate
    for (let i = 0; i < ws.length; i++) {
      const q = ws[i] / max
      c.globalAlpha = 0.2 + 0.7 * q
      c.beginPath()
      c.arc(X(pts[2][i]), Y(pts[3][i]), 1.3 + 2.6 * Math.sqrt(q), 0, TAU)
      c.fill()
    }
    c.globalAlpha = 1
    c.strokeStyle = C.estimate
    c.lineWidth = 2
    c.beginPath()
    c.arc(X(x[2]), Y(x[3]), 8, 0, TAU)
    c.stroke()
    const tx = X(frame.s[2])
    const ty = Y(frame.s[3])
    line(c, tx - 7, ty, tx + 7, ty, C.text, 2)
    line(c, tx, ty - 7, tx, ty + 7, C.text, 2)
    c.restore()
    text(c, 'rate (rad/s)', L + 5, T + 8, { font: `11px ${SANS}` })
    text(c, 'lean', R - 4, B - 8, { align: 'right', font: `11px ${SANS}` })
  }
}

/** The winning force plan as bars. Only the first bar is ever used. */
export function drawPlan(canvas, w, h, { frame, params }) {
  const c = fit(canvas, w, h)
  if (!c) return
  c.clearRect(0, 0, w, h)
  const L = 38
  const R = w - 6
  const T = 8
  const B = h - 20
  const { plan, candidates } = frame.info
  const F = params.fmax
  const Y = (v) => (T + B) / 2 - (v / F) * ((B - T) / 2)
  for (const v of [-F, 0, F]) {
    line(c, L, Y(v), R, Y(v), v ? C.grid : C.gridStrong)
    text(c, num(v), L - 5, clamp(Y(v), T + 4, B - 4), { align: 'right' })
  }
  if (!plan || frame.phase === 'swing') {
    text(c, 'Planner idle during swing-up', (L + R) / 2, T + 20, { align: 'center', font: `12px ${SANS}` })
    return
  }
  const n = plan.length
  const bw = (R - L) / n
  if (candidates) {
    const step = Math.max(1, Math.floor(candidates.length / 40))
    c.lineWidth = 1
    c.strokeStyle = alpha(C.target, 0.16)
    c.beginPath()
    for (let i = 0; i < candidates.length; i += step) {
      const p = candidates[i].plan
      for (let j = 0; j < p.length; j++) {
        c[j ? 'lineTo' : 'moveTo'](L + j * bw, Y(p[j]))
        c.lineTo(L + (j + 1) * bw, Y(p[j]))
      }
    }
    c.stroke()
  }
  for (let j = 0; j < n; j++) {
    c.fillStyle = j ? alpha(C.estimate, 0.75) : C.motor
    const y = Y(plan[j])
    c.fillRect(L + j * bw + 1, Math.min(y, Y(0)), Math.max(1, bw - 2), Math.max(1.5, Math.abs(y - Y(0))))
  }
  text(c, 'now', L + 1, h - 8, { colour: C.motor, font: `600 11px ${SANS}` })
  text(c, `+${(n * MPC_DT).toFixed(2)} s`, R, h - 8, { align: 'right' })
}

const FORCE_NAME = ['−−', '−', '0', '+', '++']
/** The 5×5 rule table, lit by how strongly each rule fires, and the blended force below it. */
export function drawFuzzy(canvas, w, h, { info, F, params }) {
  const c = fit(canvas, w, h)
  if (!c) return
  c.clearRect(0, 0, w, h)
  const th = info.th || 0
  const om = info.w || 0
  const mT = memberships(th, params.tw)
  const mW = memberships(om, params.dw)
  const L = 46
  const T = 30
  const foot = 46
  const cw = (w - L - 4) / 5
  const ch = (h - T - foot) / 5
  text(c, 'rate →', 2, 9, { font: `11px ${SANS}` })
  text(c, 'lean ↓', 2, 23, { font: `11px ${SANS}` })
  for (let i = 0; i < 5; i++) {
    text(c, FUZZY_LABELS[i], L + (i + 0.5) * cw, 10, { align: 'center', colour: mW[i] ? C.text : C.muted, font: `600 11px ${MONO}` })
    c.fillStyle = C.grid
    c.fillRect(L + i * cw + 3, 19, cw - 6, 4)
    c.fillStyle = C.estimate
    c.fillRect(L + i * cw + 3, 19, (cw - 6) * mW[i], 4)
    const y = T + i * ch
    text(c, FUZZY_LABELS[i], 2, y + ch / 2, { colour: mT[i] ? C.text : C.muted, font: `600 11px ${MONO}` })
    c.fillStyle = C.grid
    c.fillRect(L - 18, y + 3, 4, ch - 6)
    c.fillStyle = C.estimate
    c.fillRect(L - 18, y + 3 + (ch - 6) * (1 - mT[i]), 4, (ch - 6) * mT[i])
    for (let j = 0; j < 5; j++) {
      const s = mT[i] * mW[j]
      const x = L + j * cw
      c.fillStyle = s ? alpha(C.motor, 0.14 + 0.86 * s) : '#13151a'
      c.beginPath()
      c.roundRect(x + 1, y + 1, cw - 2, ch - 2, 3)
      c.fill()
      text(c, FUZZY_LABELS[FUZZY_RULES[i][j] + 2], x + cw / 2, y + ch / 2 + 0.5, { align: 'center', colour: s > 0.5 ? '#17120a' : s ? C.text : C.muted, font: `600 11px ${MONO}` })
    }
  }
  const y = h - 26
  const X = (v) => L + 6 + ((v / params.fmax + 1) / 2) * (w - L - 16)
  line(c, X(-params.fmax), y, X(params.fmax), y, C.gridStrong, 2)
  for (let k = -2; k <= 2; k++) {
    const s = (info.fires || []).filter((f) => f.out === k).reduce((a, f) => a + f.strength, 0)
    const x = X((k / 2) * params.fmax)
    c.fillStyle = s ? C.motor : C.gridStrong
    c.beginPath()
    c.arc(x, y, 3 + 5 * Math.min(1, s), 0, TAU)
    c.fill()
    text(c, FORCE_NAME[k + 2], x, h - 8, { align: 'center' })
  }
  text(c, 'force', 2, y, { font: `11px ${SANS}` })
  const x = X(clamp(F, -params.fmax, params.fmax))
  c.fillStyle = C.text
  c.beginPath()
  c.moveTo(x, y - 3)
  c.lineTo(x - 6, y - 13)
  c.lineTo(x + 6, y - 13)
  c.fill()
}

/** Five overlapping triangles for one input, and where the present reading cuts them. */
export function drawMembership(canvas, w, h, { value, width }) {
  const c = fit(canvas, w, h)
  if (!c) return
  c.clearRect(0, 0, w, h)
  const L = 8
  const R = w - 8
  const T = 22
  const B = h - 20
  const span = width * 2.6
  const X = (v) => L + ((clamp(v, -span, span) / span + 1) / 2) * (R - L)
  const Y = (m) => B - m * (B - T)
  const now = memberships(value, width)
  line(c, L, B, R, B, C.gridStrong)
  for (let k = 0; k < 5; k++) {
    c.beginPath()
    c.moveTo(L, B)
    for (let i = 0; i <= 120; i++) {
      const v = -span + (2 * span * i) / 120
      c.lineTo(X(v), Y(memberships(v, width)[k]))
    }
    c.lineTo(R, B)
    c.fillStyle = alpha(C.estimate, 0.04 + 0.22 * now[k])
    c.fill()
    c.strokeStyle = alpha(C.estimate, now[k] ? 1 : 0.35)
    c.lineWidth = now[k] ? 2 : 1
    c.stroke()
    const cx = X((k - 2) * width)
    text(c, FUZZY_LABELS[k], cx, 9, { align: 'center', colour: now[k] ? C.text : C.muted, font: `600 11px ${MONO}` })
    if (now[k] > 0.005) text(c, `${Math.round(now[k] * 100)}%`, cx, h - 8, { align: 'center', colour: C.estimate })
  }
  line(c, X(value), T - 4, X(value), B, C.text, 2)
}

/** Auto-tune: every trial's lean over time, best one bright. */
export function drawTrials(canvas, w, h, { traces, best }) {
  const c = fit(canvas, w, h)
  if (!c) return
  c.clearRect(0, 0, w, h)
  const L = 34
  const R = w - 6
  const T = 6
  const B = h - 20
  const lim = 0.5
  const n = 90
  const X = (i) => L + (i / n) * (R - L)
  const Y = (v) => (T + B) / 2 - (v / lim) * ((B - T) / 2)
  for (const v of [-20, 0, 20]) {
    line(c, L, Y(v / DEG), R, Y(v / DEG), v ? C.grid : C.gridStrong)
    text(c, `${num(v)}°`, L - 4, Y(v / DEG), { align: 'right' })
  }
  for (let s = 0; s <= 6; s += 2) text(c, `${s} s`, clamp(X(s * 15), L + 8, R - 10), h - 8, { align: 'center' })
  c.setLineDash([3, 3])
  line(c, X(45), T, X(45), B, alpha(C.shove, 0.8))
  c.setLineDash([])
  text(c, 'shove', X(45) + 5, T + 6, { colour: C.shove, font: `600 11px ${SANS}` })
  c.save()
  c.beginPath()
  c.rect(L, T, R - L, B - T)
  c.clip()
  const path = (t) => {
    c.beginPath()
    t.forEach((v, i) => c[i ? 'lineTo' : 'moveTo'](X(i), Y(v)))
    c.stroke()
  }
  c.strokeStyle = 'rgba(140,155,190,.16)'
  c.lineWidth = 1
  traces.forEach(path)
  if (best) {
    c.strokeStyle = C.motor
    c.lineWidth = 2.4
    path(best)
  }
  c.restore()
}

/** Line chart used by the lessons. series: [{ pts:[[x,y]], colour, width, dash, area }] */
export function drawChart(canvas, w, h, { series, x, y, xlabel, ylabel, marks = [], yTicks }) {
  const c = fit(canvas, w, h)
  if (!c) return
  c.clearRect(0, 0, w, h)
  const L = 42
  const R = w - 10
  const T = 20
  const B = h - 32
  const X = (v) => L + ((v - x[0]) / (x[1] - x[0])) * (R - L)
  const Y = (v) => B - ((v - y[0]) / (y[1] - y[0])) * (B - T)
  const sx = niceStep(x[1] - x[0], w < 420 ? 4 : 8)
  for (let v = Math.ceil(x[0] / sx - 1e-9) * sx; v <= x[1] + 1e-9; v += sx) {
    line(c, X(v), T, X(v), B, C.grid)
    text(c, num(+v.toFixed(3)), clamp(X(v), L + 4, R - 6), B + 11, { align: 'center' })
  }
  const sy = yTicks || niceStep(y[1] - y[0], 4)
  for (let v = Math.ceil(y[0] / sy - 1e-9) * sy; v <= y[1] + 1e-9; v += sy) {
    line(c, L, Y(v), R, Y(v), Math.abs(v) < 1e-9 ? C.gridStrong : C.grid)
    text(c, num(+v.toFixed(3)), L - 6, Y(v), { align: 'right' })
  }
  if (xlabel) text(c, xlabel, R, h - 7, { align: 'right', font: `11px ${SANS}` })
  if (ylabel) text(c, ylabel, L, 8, { font: `11px ${SANS}` })
  c.save()
  c.beginPath()
  c.rect(L, T - 2, R - L, B - T + 4)
  c.clip()
  for (const s of series) {
    c.strokeStyle = s.colour
    c.lineWidth = s.width || 2
    c.lineJoin = 'round'
    c.setLineDash(s.dash || [])
    c.beginPath()
    s.pts.forEach(([px, py], i) => {
      if (i && s.step) c.lineTo(X(px), Y(s.pts[i - 1][1]))
      c[i ? 'lineTo' : 'moveTo'](X(px), Y(py))
    })
    c.stroke()
    if (s.area) {
      c.lineTo(X(s.pts[s.pts.length - 1][0]), Y(0))
      c.lineTo(X(s.pts[0][0]), Y(0))
      c.fillStyle = alpha(s.colour, 0.15)
      c.fill()
    }
  }
  c.setLineDash([])
  c.restore()
  for (const m of marks) {
    if (m.x !== undefined && m.line) {
      c.setLineDash([3, 3])
      line(c, X(m.x), T, X(m.x), B, m.colour)
      c.setLineDash([])
    }
    text(c, m.text, X(m.x) + (m.dx || 0), m.y === undefined ? T + 8 : Y(m.y) + (m.dy || 0), { colour: m.colour, align: m.align || 'left', font: `600 12px ${SANS}` })
  }
}
export { line, text }
