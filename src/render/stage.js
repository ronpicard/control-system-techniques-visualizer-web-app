import { clamp, wrapAngle } from '../sim/physics.js'
import { alpha, C, fit, MONO, SANS } from './theme.js'

const CART_W = 0.6
const CART_H = 0.15
const WHEEL = 0.066
const PIVOT = 0.2 // pivot height above the rail, metres
const TAU = Math.PI * 2
const TRAIL_FROM = [13, 15, 19]
const TRAIL_TO = [178, 124, 52]
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`
const ease = (t) => t * t * (3 - 2 * t)

/** Draws the machine. World metres: x along the rail, y up from the pivot. */
export class StageView {
  constructor(canvas) {
    this.canvas = canvas
    this.cam = 0
    this.zoom = 0
    this.zoomTo = 0
    this.calm = 0
    this.pulse = null
    this.dispF = 0
    this.w = 1
    this.h = 1
  }

  resize(w, h) {
    this.w = Math.max(1, w)
    this.h = Math.max(1, h)
    this.back = null
  }

  /** Camera: close on the balancing pole, wide enough for a full circle once it falls. */
  layout() {
    const { w, h } = this
    const top = h < 300 ? 38 : 52
    const near = Math.min((Math.min(h * 0.86, h - 50) - top) / (1.5 + PIVOT + 0.14), w / 2.7)
    const far = Math.min((h - top - 18) / 3.35, w / 3.3)
    const z = ease(this.zoom)
    this.s = near + (far - near) * z
    const nearRail = Math.max(Math.min(h * 0.86, h - 50), top + near * 1.84)
    this.railY = Math.min(nearRail, h - 50) * (1 - z) + (top + far * 1.8 + Math.max(0, h - top - 18 - far * 3.35) / 2) * z
    this.pivotY = this.railY - PIVOT * this.s
  }

  sx(x) {
    return this.w / 2 + (x - this.cam) * this.s
  }
  toWorld(px, py) {
    return { x: (px - this.w / 2) / this.s + this.cam, y: (this.pivotY - py) / this.s }
  }
  targetY() {
    return Math.min(this.railY + Math.max(36, this.s * 0.19), this.h - 14)
  }

  /** What is under the pointer: the bob, the target flag, or nothing. */
  hit(px, py, touch) {
    const r = touch ? 40 : 26
    if (Math.hypot(px - this.bobX, py - this.bobY) < Math.max(r, this.bobR + 12)) return 'bob'
    if (Math.abs(py - this.targetY()) < (touch ? 26 : 18)) return 'target'
    // Grabbing the rod counts as grabbing the bob.
    const dx = this.bobX - this.pivotX
    const dy = this.bobY - this.pivotY
    const t = clamp(((px - this.pivotX) * dx + (py - this.pivotY) * dy) / (dx * dx + dy * dy || 1), 0.35, 1)
    if (Math.hypot(px - this.pivotX - t * dx, py - this.pivotY - t * dy) < (touch ? 24 : 12)) return 'bob'
    return null
  }

  draw({ frame, history, end, mix: part, mode, plant, target, dt, reduced, paused }) {
    if (this.w < 80 || this.h < 100) return // a frame that is still hidden or being laid out
    const c = fit(this.canvas, this.w, this.h)
    if (!c) return
    const a = frame.prev
    const b = frame.s
    const st = b.map((v, i) => a[i] + (v - a[i]) * part)
    const [x, v, th] = st
    this.updateCamera(x, th, dt, frame)
    this.layout()
    const s = this.s
    const l = plant.l
    this.pivotX = this.sx(x)
    this.bobX = this.sx(x + l * Math.sin(th))
    this.bobY = this.pivotY - l * s * Math.cos(th)
    this.bobR = Math.max(8, s * 0.075 * Math.cbrt(plant.m))

    this.backdrop(c, th)
    this.protractor(c, th, l)
    if (mode === 'mpc' && frame.phase === 'control') this.fan(c, frame, l)
    this.trail(c, history, end, l, reduced)
    this.targetX = target
    this.rail(c)
    this.targetFlag(c, target, frame)
    if (frame.est?.pts) this.cloud(c, frame.est, l)
    if (frame.est && !frame.est.pts) this.ellipse(c, frame.est, l)
    this.cart(c, x, v, frame)
    this.forces(c, frame, dt, mode)
    this.pole(c, this.pivotX, this.pivotY, th, l * s, frame)
    if (frame.est) this.ghost(c, frame.est.x, l, C.estimate, 'estimate')
    if (mode === 'mrac' && frame.info.ref !== undefined && frame.phase === 'control') {
      this.ghost(c, [x, 0, th - wrapAngle(th) + frame.info.ref, 0], l, C.target, 'model')
    }
    if (frame.grabbed) this.finger(c, frame.grabbed)
    this.celebrate(c, frame, dt, reduced, paused)
  }

  updateCamera(x, th, dt, frame) {
    if (Math.abs(x - this.cam) > 6) this.cam = x
    this.cam += (x - this.cam) * (1 - Math.exp(-dt * 4))
    const lim = (this.w * 0.26) / (this.s || 100)
    this.cam = clamp(this.cam, x - lim, x + lim)
    const lean = Math.abs(wrapAngle(th))
    if (lean > 1) {
      this.zoomTo = 1
      this.calm = 0
    } else if (lean < 0.6 && !frame.grabbed) {
      this.calm += dt
      if (this.calm > 0.7) this.zoomTo = 0
    }
    this.zoom += (this.zoomTo - this.zoom) * (1 - Math.exp(-dt * 5))
    if (Math.abs(this.zoomTo - this.zoom) < 0.001) this.zoom = this.zoomTo
  }

  backdrop(c, th) {
    const { w, h, s, railY } = this
    if (!this.back) {
      const g = c.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, '#0d0f13')
      g.addColorStop(0.72, '#0a0b0e')
      g.addColorStop(1, '#060709')
      this.back = g
    }
    c.fillStyle = this.back
    c.fillRect(0, 0, w, h)
    // Work light following the pole.
    const lx = this.pivotX + Math.sin(th) * s * 0.4
    const glow = c.createRadialGradient(lx, railY - s, 0, lx, railY - s, Math.max(s * 2.6, 260))
    glow.addColorStop(0, 'rgba(255,196,120,.085)')
    glow.addColorStop(0.5, 'rgba(150,170,210,.03)')
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = glow
    c.fillRect(0, 0, w, h)
    // Metre lines on the back wall, slightly slower than the rail for depth.
    const k = 0.8
    const ps = s * k
    const from = Math.floor(this.cam * 1 - w / 2 / ps) - 1
    const to = Math.ceil(this.cam + w / 2 / ps) + 1
    for (let i = from * 2; i <= to * 2; i++) {
      const px = Math.round(w / 2 + (i / 2 - this.cam) * ps) + 0.5
      const major = i % 2 === 0
      const g = c.createLinearGradient(0, railY - s * 1.9, 0, railY)
      g.addColorStop(0, 'rgba(160,175,205,0)')
      g.addColorStop(1, `rgba(160,175,205,${major ? 0.13 : 0.05})`)
      c.strokeStyle = g
      c.lineWidth = 1
      c.beginPath()
      c.moveTo(px, Math.max(0, railY - s * 1.9))
      c.lineTo(px, railY)
      c.stroke()
    }
  }

  protractor(c, th, l) {
    const { s, pivotX: px, pivotY: py } = this
    const r = l * s + this.bobR + 14
    const near = 1 - ease(this.zoom)
    c.save()
    c.lineWidth = 1
    const lean = wrapAngle(th)
    for (let d = -180; d < 180; d += 5) {
      const t = (d * Math.PI) / 180
      const dist = Math.abs(wrapAngle(t - lean))
      const reach = Math.abs(d) <= 60 ? 1 : 1 - near
      const o = Math.max(0, 0.42 - dist * 0.42) * reach + (d % 45 === 0 ? 0.14 * reach : 0)
      if (o < 0.02) continue
      const len = d % 15 === 0 ? 10 : 5
      c.strokeStyle = `rgba(200,208,225,${o})`
      c.beginPath()
      c.moveTo(px + Math.sin(t) * r, py - Math.cos(t) * r)
      c.lineTo(px + Math.sin(t) * (r + len), py - Math.cos(t) * (r + len))
      c.stroke()
    }
    // Plumb line: where upright is.
    c.setLineDash([2, 6])
    c.strokeStyle = 'rgba(200,208,225,.28)'
    c.beginPath()
    c.moveTo(px, py)
    c.lineTo(px, py - r - 12)
    c.stroke()
    c.setLineDash([])
    if (Math.abs(lean) > 0.015) {
      c.strokeStyle = alpha(C.motor, 0.65)
      c.lineWidth = 2
      c.beginPath()
      c.arc(px, py, s * 0.42, -Math.PI / 2 + Math.min(0, lean), -Math.PI / 2 + Math.max(0, lean))
      c.stroke()
    }
    c.restore()
  }

  trail(c, history, end, l, reduced) {
    const n = reduced ? 20 : 80
    const from = Math.max(1, end - n)
    c.lineCap = 'round'
    for (let i = from; i <= end; i++) {
      const p = history[i - 1].s
      const q = i === end ? null : history[i].s
      const k = (i - from + 1) / (end - from + 1)
      const x1 = this.sx(p[0] + l * Math.sin(p[2]))
      const y1 = this.pivotY - l * this.s * Math.cos(p[2])
      const x2 = q ? this.sx(q[0] + l * Math.sin(q[2])) : this.bobX
      const y2 = q ? this.pivotY - l * this.s * Math.cos(q[2]) : this.bobY
      if (Math.abs(x2 - x1) + Math.abs(y2 - y1) < 0.15) continue
      // Mixed against the dark wall instead of using transparency, so the round joints do not show as beads.
      c.strokeStyle = mix(TRAIL_FROM, TRAIL_TO, k * k)
      c.lineWidth = 1 + this.bobR * 0.7 * k * k
      c.beginPath()
      c.moveTo(x1, y1)
      c.lineTo(x2, y2)
      c.stroke()
    }
  }

  rail(c) {
    const { w, s, railY } = this
    const t = Math.max(9, s * 0.075)
    const g = c.createLinearGradient(0, railY, 0, railY + t)
    g.addColorStop(0, '#dfe4ec')
    g.addColorStop(0.1, '#8d95a3')
    g.addColorStop(0.42, '#4a505c')
    g.addColorStop(0.5, '#15171b')
    g.addColorStop(0.62, '#15171b')
    g.addColorStop(0.7, '#5b626f')
    g.addColorStop(1, '#22252b')
    c.fillStyle = 'rgba(0,0,0,.5)'
    c.fillRect(0, railY + t, w, 6)
    c.fillStyle = g
    c.fillRect(0, railY, w, t)
    const x0 = this.cam - w / 2 / s
    const x1 = this.cam + w / 2 / s
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = `11px ${MONO}`
    for (let i = Math.floor(x0 * 10); i <= Math.ceil(x1 * 10); i++) {
      const px = this.sx(i / 10)
      const metre = i % 10 === 0
      const half = i % 5 === 0
      c.fillStyle = metre ? '#c9cfda' : half ? '#6b7280' : '#3b404a'
      c.fillRect(px - 0.5, railY + t + 3, 1, metre ? 10 : half ? 7 : 4)
      if (metre) {
        c.fillStyle = C.muted
        if (Math.abs(px - this.sx(this.targetX)) > 52) c.fillText(String(i / 10).replace('-', '−'), px, this.targetY())
        // Bracket and bolts holding the rail.
        const bw = s * 0.11
        const bg = c.createLinearGradient(px - bw / 2, 0, px + bw / 2, 0)
        bg.addColorStop(0, '#2a2e35')
        bg.addColorStop(0.5, '#454b56')
        bg.addColorStop(1, '#23262c')
        c.fillStyle = bg
        c.beginPath()
        c.roundRect(px - bw / 2, railY + t * 0.28, bw, t * 0.62, 2)
        c.fill()
        c.fillStyle = '#9aa2b0'
        c.beginPath()
        c.arc(px, railY + t * 0.59, Math.max(1.4, s * 0.011), 0, TAU)
        c.fill()
      }
    }
    this.railT = t
  }

  targetFlag(c, target, frame) {
    const { w, railY, railT } = this
    const y = this.targetY()
    const raw = this.sx(target)
    const px = clamp(raw, 26, w - 26)
    const off = Math.abs(raw - px) > 1
    c.save()
    c.fillStyle = C.target
    c.strokeStyle = C.target
    if (!off) {
      c.globalAlpha = 0.5
      c.setLineDash([3, 4])
      c.lineWidth = 1
      c.beginPath()
      c.moveTo(px, railY - this.s * 0.34)
      c.lineTo(px, y - 9)
      c.stroke()
      c.setLineDash([])
      c.globalAlpha = 1
      c.beginPath()
      c.moveTo(px, railY + railT + 2)
      c.lineTo(px - 6, railY + railT + 11)
      c.lineTo(px + 6, railY + railT + 11)
      c.fill()
    }
    const label = `${off && raw < 0 ? '‹ ' : ''}${target.toFixed(1)} m${off && raw > w ? ' ›' : ''}`
    c.font = `600 12px ${MONO}`
    const tw = c.measureText(label).width + 18
    const lx = clamp(px, tw / 2 + 6, w - tw / 2 - 6)
    c.fillStyle = '#0d1420'
    c.beginPath()
    c.roundRect(lx - tw / 2, y - 11, tw, 22, 11)
    c.fill()
    c.lineWidth = 1.25
    c.stroke()
    c.fillStyle = C.target
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(label, lx, y + 0.5)
    c.restore()
  }

  cart(c, x, v, frame) {
    const { s, railY } = this
    const cx = this.sx(x)
    const w = CART_W * s
    const h = CART_H * s
    const top = railY - WHEEL * s * 1.35 - h
    const wr = WHEEL * s
    // Contact shadow
    const sh = c.createRadialGradient(cx, railY + 2, 0, cx, railY + 2, w * 0.62)
    sh.addColorStop(0, 'rgba(0,0,0,.75)')
    sh.addColorStop(1, 'rgba(0,0,0,0)')
    c.save()
    c.translate(0, railY + 2)
    c.scale(1, 0.12)
    c.translate(0, -(railY + 2))
    c.fillStyle = sh
    c.fillRect(cx - w, railY - w, w * 2, w * 2)
    c.restore()
    // Wheels roll without slipping.
    for (const k of [-0.34, 0.34]) {
      const wx = cx + k * w
      const wy = railY - wr
      const g = c.createRadialGradient(wx - wr * 0.3, wy - wr * 0.4, wr * 0.1, wx, wy, wr)
      g.addColorStop(0, '#4b515d')
      g.addColorStop(0.7, '#262a32')
      g.addColorStop(1, '#0e1013')
      c.fillStyle = g
      c.beginPath()
      c.arc(wx, wy, wr, 0, TAU)
      c.fill()
      c.strokeStyle = '#8f98a8'
      c.lineWidth = Math.max(1.2, s * 0.009)
      c.stroke()
      c.strokeStyle = '#c3cad6'
      c.lineWidth = Math.max(1.2, s * 0.012)
      c.beginPath()
      for (let q = 0; q < 3; q++) {
        const a = x / WHEEL + (q * Math.PI) / 3
        c.moveTo(wx + Math.cos(a) * wr * 0.66, wy + Math.sin(a) * wr * 0.66)
        c.lineTo(wx - Math.cos(a) * wr * 0.66, wy - Math.sin(a) * wr * 0.66)
      }
      c.stroke()
      c.fillStyle = '#e8ecf3'
      c.beginPath()
      c.arc(wx, wy, wr * 0.22, 0, TAU)
      c.fill()
    }
    // Body: machined block with a chamfer, side cheeks and a recessed plate.
    const body = c.createLinearGradient(0, top, 0, top + h)
    body.addColorStop(0, '#eef1f6')
    body.addColorStop(0.06, '#aab2bf')
    body.addColorStop(0.4, '#6c7482')
    body.addColorStop(0.92, '#343943')
    body.addColorStop(1, '#1d2026')
    c.fillStyle = body
    c.beginPath()
    c.roundRect(cx - w / 2, top, w, h, h * 0.16)
    c.fill()
    const sheen = c.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0)
    sheen.addColorStop(0, 'rgba(0,0,0,.45)')
    sheen.addColorStop(0.16, 'rgba(255,255,255,.12)')
    sheen.addColorStop(0.5, 'rgba(255,255,255,0)')
    sheen.addColorStop(0.86, 'rgba(255,255,255,.08)')
    sheen.addColorStop(1, 'rgba(0,0,0,.5)')
    c.fillStyle = sheen
    c.fill()
    for (const k of [-1, 1]) {
      const px = cx + k * w * 0.31
      c.fillStyle = '#16181d'
      c.beginPath()
      c.roundRect(px - w * 0.13, top + h * 0.3, w * 0.26, h * 0.42, h * 0.08)
      c.fill()
      c.strokeStyle = 'rgba(255,255,255,.14)'
      c.lineWidth = 1
      c.stroke()
    }
    // Drive meter: bars light up on the side being pushed.
    const F = this.dispF
    for (let i = 0; i < 4; i++) {
      const on = Math.abs(F) > 4 + i * 26
      const px = cx + Math.sign(F || 1) * w * (0.225 + i * 0.057)
      c.fillStyle = on ? C.motor : 'rgba(0,0,0,0)'
      c.fillRect(px - w * 0.017, top + h * 0.4, w * 0.034, h * 0.22)
    }
    for (const [ox, oy] of [[-0.46, 0.16], [0.46, 0.16], [-0.46, 0.84], [0.46, 0.84]]) {
      c.fillStyle = '#20232a'
      c.beginPath()
      c.arc(cx + ox * w, top + oy * h, Math.max(1.2, s * 0.009), 0, TAU)
      c.fill()
    }
    // Bearing block for the pivot.
    const bg = c.createLinearGradient(cx - w * 0.12, 0, cx + w * 0.12, 0)
    bg.addColorStop(0, '#3a3f4a')
    bg.addColorStop(0.45, '#9aa3b2')
    bg.addColorStop(1, '#2a2e36')
    c.fillStyle = bg
    c.beginPath()
    c.moveTo(cx - w * 0.15, top + h * 0.95)
    c.lineTo(cx - w * 0.075, this.pivotY - s * 0.028)
    c.arc(cx, this.pivotY, s * 0.05, Math.PI, 0)
    c.lineTo(cx + w * 0.15, top + h * 0.95)
    c.closePath()
    c.fill()
  }

  pole(c, px, py, th, len) {
    const { s, bobR } = this
    const g = c.createLinearGradient(-s * 0.02, 0, s * 0.02, 0)
    g.addColorStop(0, '#4c525e')
    g.addColorStop(0.3, '#f4f6fa')
    g.addColorStop(0.55, '#a5adbb')
    g.addColorStop(1, '#2c3038')
    c.save()
    c.translate(px, py)
    c.rotate(th)
    const r = Math.max(2.4, s * 0.015)
    c.shadowColor = 'rgba(0,0,0,.6)'
    c.shadowBlur = 8
    c.shadowOffsetY = 3
    c.fillStyle = g
    c.beginPath()
    c.moveTo(-r * 1.15, 0)
    c.lineTo(-r * 0.75, -len + bobR)
    c.lineTo(r * 0.75, -len + bobR)
    c.lineTo(r * 1.15, 0)
    c.fill()
    c.shadowColor = 'transparent'
    // Collars
    for (const [d, k] of [[s * 0.075, 2], [len - bobR - s * 0.012, 1.9]]) {
      c.fillStyle = g
      c.beginPath()
      c.roundRect(-r * k, -d - s * 0.018, r * k * 2, s * 0.036, 2)
      c.fill()
    }
    c.restore()
    // Pivot hub
    const hr = s * 0.036
    const hub = c.createRadialGradient(px - hr * 0.4, py - hr * 0.4, 0, px, py, hr)
    hub.addColorStop(0, '#fff')
    hub.addColorStop(0.5, '#8a93a2')
    hub.addColorStop(1, '#23262d')
    c.fillStyle = hub
    c.beginPath()
    c.arc(px, py, hr, 0, TAU)
    c.fill()
    c.fillStyle = '#0c0d10'
    c.beginPath()
    c.arc(px, py, hr * 0.32, 0, TAU)
    c.fill()
    // Brass bob, lit from the upper left whatever its angle.
    const bx = this.bobX
    const by = this.bobY
    const brass = c.createRadialGradient(bx - bobR * 0.38, by - bobR * 0.45, bobR * 0.05, bx, by, bobR * 1.02)
    brass.addColorStop(0, '#fff6df')
    brass.addColorStop(0.18, '#ffd58a')
    brass.addColorStop(0.5, '#e69b34')
    brass.addColorStop(0.82, '#85511a')
    brass.addColorStop(1, '#3a220b')
    c.save()
    c.shadowColor = alpha(C.motor, 0.35)
    c.shadowBlur = bobR * 1.4
    c.fillStyle = brass
    c.beginPath()
    c.arc(bx, by, bobR, 0, TAU)
    c.fill()
    c.restore()
    c.strokeStyle = 'rgba(160,190,230,.38)'
    c.lineWidth = Math.max(1, bobR * 0.09)
    c.beginPath()
    c.arc(bx, by, bobR * 0.92, 0.15 * Math.PI, 0.62 * Math.PI)
    c.stroke()
  }

  ghost(c, x, l, colour, label) {
    const { s } = this
    const px = this.sx(x[0])
    const bx = px + Math.sin(x[2]) * l * s
    const by = this.pivotY - Math.cos(x[2]) * l * s
    c.save()
    c.strokeStyle = colour
    c.lineWidth = 2
    c.setLineDash([7, 5])
    c.beginPath()
    c.moveTo(px, this.pivotY)
    c.lineTo(bx, by)
    c.stroke()
    c.setLineDash([])
    c.beginPath()
    c.arc(bx, by, this.bobR * 1.25, 0, TAU)
    c.stroke()
    if (label === 'estimate') {
      c.globalAlpha = 0.55
      c.beginPath()
      c.roundRect(px - (CART_W * s) / 2, this.railY - (WHEEL * 1.35 + CART_H) * s, CART_W * s, CART_H * s, 4)
      c.stroke()
      c.globalAlpha = 1
    }
    c.fillStyle = colour
    c.font = `600 12px ${SANS}`
    c.textBaseline = 'middle'
    const right = bx >= this.bobX - 1
    c.textAlign = right ? 'left' : 'right'
    c.fillText(label, bx + (right ? 1 : -1) * (this.bobR * 1.25 + 7), by)
    c.restore()
  }

  /** 2σ ellipse of the bob's position implied by the Kalman covariance. */
  ellipse(c, est, l) {
    const { x, P } = est
    const cs = Math.cos(x[2]) * l
    const sn = -Math.sin(x[2]) * l
    const xx = P[0][0] + 2 * cs * P[0][2] + cs * cs * P[2][2]
    const yy = sn * sn * P[2][2] + 1e-6
    const xy = sn * P[0][2] + cs * sn * P[2][2]
    const m = (xx + yy) / 2
    const d = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy)
    const ang = 0.5 * Math.atan2(2 * xy, xx - yy)
    c.save()
    c.translate(this.sx(x[0]) + Math.sin(x[2]) * l * this.s, this.pivotY - Math.cos(x[2]) * l * this.s)
    c.rotate(-ang)
    c.fillStyle = alpha(C.estimate, 0.14)
    c.strokeStyle = alpha(C.estimate, 0.6)
    c.lineWidth = 1
    c.beginPath()
    c.ellipse(0, 0, 2 * Math.sqrt(m + d) * this.s + this.bobR, 2 * Math.sqrt(Math.max(0, m - d)) * this.s + this.bobR, 0, 0, TAU)
    c.fill()
    c.stroke()
    c.restore()
  }

  cloud(c, est, l) {
    const n = est.w.length
    let max = 0
    for (let i = 0; i < n; i++) if (est.w[i] > max) max = est.w[i]
    c.save()
    c.fillStyle = C.estimate
    for (let i = 0; i < n; i++) {
      const k = est.w[i] / max
      if (k < 0.02) continue
      const th = est.pts[2][i]
      const px = this.sx(est.pts[0][i]) + Math.sin(th) * l * this.s
      const py = this.pivotY - Math.cos(th) * l * this.s
      c.globalAlpha = 0.18 + 0.5 * k
      c.beginPath()
      c.arc(px, py, 1.3 + 1.6 * k, 0, TAU)
      c.fill()
    }
    c.restore()
  }

  /** Every future MPC considered, as paths of the bob; the winner glows. */
  fan(c, frame, l) {
    const { candidates, best, shift } = frame.info
    if (!best) return
    const off = frame.ref + shift
    const line = (path) => {
      c.beginPath()
      c.moveTo(this.sx(frame.prev[0]) + Math.sin(frame.prev[2]) * l * this.s, this.pivotY - Math.cos(frame.prev[2]) * l * this.s)
      for (const p of path) c.lineTo(this.sx(p[0] + off) + Math.sin(p[2]) * l * this.s, this.pivotY - Math.cos(p[2]) * l * this.s)
      c.stroke()
    }
    c.save()
    c.lineJoin = 'round'
    if (candidates) {
      const step = Math.max(1, Math.floor(candidates.length / 70))
      c.lineWidth = 1
      for (let i = 0; i < candidates.length; i += step) {
        const worse = Math.min(1, (candidates[i].cost - best.cost) / (best.cost + 3))
        c.strokeStyle = alpha(C.target, 0.34 - 0.2 * worse)
        line(candidates[i].path)
      }
    }
    c.strokeStyle = alpha(C.estimate, 0.25)
    c.lineWidth = 7
    line(best.path)
    c.strokeStyle = C.estimate
    c.lineWidth = 2.5
    line(best.path)
    const e = best.path[best.path.length - 1]
    c.fillStyle = C.estimate
    best.path.forEach((p, i) => {
      if (i % 3 && p !== e) return
      c.beginPath()
      c.arc(this.sx(p[0] + off) + Math.sin(p[2]) * l * this.s, this.pivotY - Math.cos(p[2]) * l * this.s, p === e ? 5 : 2.6, 0, TAU)
      c.fill()
    })
    c.restore()
  }

  arrow(c, x, y, len, colour, label, below) {
    if (Math.abs(len) < 3) return
    const d = Math.sign(len)
    const head = Math.min(13, Math.abs(len))
    const t = Math.max(5, this.s * 0.034)
    const g = c.createLinearGradient(x, 0, x + len, 0)
    g.addColorStop(0, alpha(colour, 0.15))
    g.addColorStop(1, colour)
    c.fillStyle = g
    c.beginPath()
    c.moveTo(x, y - t / 2)
    c.lineTo(x + len - d * head, y - t / 2)
    c.lineTo(x + len - d * head, y - t * 1.35)
    c.lineTo(x + len, y)
    c.lineTo(x + len - d * head, y + t * 1.35)
    c.lineTo(x + len - d * head, y + t / 2)
    c.lineTo(x, y + t / 2)
    c.fill()
    if (label) {
      c.fillStyle = colour
      c.font = `600 13px ${MONO}`
      c.textAlign = d > 0 ? 'left' : 'right'
      c.textBaseline = 'middle'
      const lx = x + len + d * 8
      const fits = lx > 50 && lx < this.w - 50
      if (fits) c.fillText(label, lx, y)
      else {
        c.textAlign = 'center'
        c.fillText(label, clamp(x + len / 2, 40, this.w - 40), y + (below ? 1 : -1) * (t * 1.35 + 11))
      }
    }
  }

  forces(c, frame, dt, mode) {
    const { s, railY } = this
    const raw = frame.F
    this.dispF += (raw - this.dispF) * (1 - Math.exp(-dt * 22))
    const F = mode === 'bb' ? raw : this.dispF
    const y = railY - (WHEEL * 1.35 + CART_H * 0.5) * s
    const edge = (CART_W / 2) * s + 7
    const reach = Math.min(this.w * 0.2, s * 0.95)
    const size = (f) => Math.sign(f) * reach * (1 - Math.exp(-Math.abs(f) / 65))
    if (Math.abs(F) > 0.8) this.arrow(c, this.pivotX + Math.sign(F) * edge, y, size(F), C.motor, `${Math.abs(F).toFixed(0)} N`)
    // A shove comes from outside: the arrow points at the cart from the other side.
    if (frame.d) {
      const d = Math.sign(frame.d)
      const len = size(frame.d) * 1.2
      this.arrow(c, this.pivotX - d * edge - len, y - s * 0.12, len, C.shove, '')
      c.fillStyle = C.shove
      c.font = `600 13px ${MONO}`
      c.textAlign = 'center'
      c.fillText(`shove ${Math.abs(frame.d).toFixed(0)} N`, clamp(this.pivotX - d * edge - len / 2, 50, this.w - 50), y - s * 0.12 - 20)
    }
  }

  finger(c, g) {
    const gx = this.sx(g.x)
    const gy = this.pivotY - g.y * this.s
    c.save()
    c.strokeStyle = C.shove
    c.fillStyle = C.shove
    c.lineWidth = 2
    c.setLineDash([2, 5])
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(this.bobX, this.bobY)
    c.lineTo(gx, gy)
    c.stroke()
    c.setLineDash([])
    c.beginPath()
    c.arc(gx, gy, 9, 0, TAU)
    c.stroke()
    c.beginPath()
    c.arc(this.bobX, this.bobY, this.bobR + 5, 0, TAU)
    c.stroke()
    c.restore()
  }

  celebrate(c, frame, dt, reduced, paused) {
    if (frame.settled && !this.wasSettled && frame.settleTime > 0.8 && !paused) this.pulse = 0
    this.wasSettled = frame.settled
    if (!frame.settled) this.pulse = null
    if (this.pulse === null) return
    this.pulse += dt / 1.1
    if (this.pulse > 1) {
      this.pulse = null
      return
    }
    const k = 1 - (1 - this.pulse) ** 3
    c.save()
    c.strokeStyle = alpha(C.estimate, (1 - this.pulse) * 0.9)
    c.lineWidth = 2
    for (const m of reduced ? [1.5] : [k * 3.4 + 1.1, k * 5 + 1.1]) {
      c.beginPath()
      c.arc(this.bobX, this.bobY, this.bobR * m, 0, TAU)
      c.stroke()
    }
    c.restore()
  }
}
