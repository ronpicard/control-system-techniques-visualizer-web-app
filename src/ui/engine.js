import { MODE } from '../sim/modes.js'
import { TICK } from '../sim/physics.js'
import { Simulator } from '../sim/simulator.js'
import { load, save } from './store.js'

const MAX_TICKS = 6 // per animation frame, so a slow device slows down instead of freezing
export const SPEEDS = [0.1, 0.25, 0.5, 1, 2]

/**
 * Owns the simulator and the clock, outside React. Views register a draw
 * function; React only hears about slow-changing things through `subscribe`.
 */
export class Engine {
  constructor(mode = 'lqr') {
    this.mode = MODE[mode] ? mode : 'lqr' // what the page shows; 'learn' leaves the machine parked
    this.sim = new Simulator(this.mode === 'learn' ? 'lqr' : this.mode)
    this.playing = this.mode !== 'learn'
    this.speed = 1
    this.cursor = null // index into history while looking back; null means live
    this.acc = 0
    this.views = new Set()
    this.listeners = new Set()
    this.version = 0
    this.best = Number(load('best')) || 0
    this.dirty = 1
    this.raf = 0
    this.kicked = false
    this.hover = null
    // Until someone touches the lab it demonstrates itself with a shove now and then.
    this.demo = true
    this.demoDir = 1
  }

  subscribe = (fn) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  snapshot = () => this.version
  emit() {
    this.version += 1
    this.dirty = 1
    this.listeners.forEach((f) => f())
  }
  addView(fn) {
    this.views.add(fn)
    this.dirty = 1
    return () => this.views.delete(fn)
  }

  start() {
    this.last = 0
    this.slow = 0
    const loop = (now) => {
      this.raf = requestAnimationFrame(loop)
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60
      this.last = now
      this.advance(dt)
    }
    this.onVisible = () => {
      cancelAnimationFrame(this.raf)
      this.last = 0
      if (!document.hidden) this.raf = requestAnimationFrame(loop)
      else this.push(0)
    }
    document.addEventListener('visibilitychange', this.onVisible)
    if (!document.hidden) this.raf = requestAnimationFrame(loop)
  }
  stop() {
    cancelAnimationFrame(this.raf)
    document.removeEventListener('visibilitychange', this.onVisible)
  }

  advance(dt) {
    if (this.playing) {
      this.acc += dt * this.speed
      let n = 0
      while (this.acc >= TICK && n < MAX_TICKS) {
        this.selfDemo()
        this.sim.tick()
        this.acc -= TICK
        n += 1
      }
      if (n === MAX_TICKS) this.acc = Math.min(this.acc, TICK)
      this.trackBest()
    }
    this.slow += dt
    const tell = this.slow > 0.1
    if (tell) this.slow = 0
    if (!this.playing && this.dirty <= 0) return
    this.dirty -= dt
    const view = this.view(dt)
    this.views.forEach((f) => f(view, tell))
  }

  view(dt) {
    const { history } = this.sim
    const end = this.cursor === null ? history.length - 1 : this.cursor
    // The picture runs one tick behind so it can glide between two known states.
    const mix = this.playing && this.cursor === null ? Math.min(1, this.acc / TICK) : 1
    const frame = history[end]
    return { sim: this.sim, history, end, frame, mix, now: frame.t - (1 - mix) * TICK, dt, paused: !this.playing, hover: this.hover, best: this.best }
  }

  selfDemo() {
    const { sim } = this
    if (!this.demo || sim.mode === 'manual' || sim.frame.phase !== 'control') return
    const quiet = sim.frame.t - sim.frame.disturbedAt
    if (sim.frame.settled ? sim.frame.calm > 1.8 : quiet > 8) {
      sim.setPush(this.demoDir)
      this.demoStop = sim.frame.t + 0.22
      this.demoDir *= -1
    } else if (this.demoStop && sim.frame.t >= this.demoStop) {
      sim.setPush(0)
      this.demoStop = 0
    }
  }
  /** The visitor has taken over. */
  takeOver() {
    if (this.demo && this.demoStop) this.sim.setPush(0)
    this.demo = false
  }

  trackBest() {
    const { sim } = this
    if (sim.mode !== 'manual') return
    const up = sim.frame.upright
    if (up > this.best) {
      this.best = up
      this.unsaved = true
    } else if (this.unsaved && up === 0) {
      save('best', this.best.toFixed(2))
      this.unsaved = false
    }
  }

  setMode(id) {
    if (!MODE[id]) return
    this.mode = id
    if (id === 'learn') this.pause()
    else {
      this.cursor = null
      this.acc = 0
      this.sim.setMode(id)
      this.playing = true
    }
    this.emit()
  }
  /** Drops the future when you act on the past. */
  commit() {
    this.takeOver()
    if (this.cursor === null) return
    this.sim.stepBack(this.sim.history.length - 1 - this.cursor)
    this.cursor = null
  }
  play() {
    this.commit()
    this.playing = true
    this.emit()
  }
  pause() {
    this.takeOver()
    this.playing = false
    this.acc = 0
    this.emit()
  }
  toggle() {
    if (this.playing) this.pause()
    else this.play()
  }
  /** Moves through recorded ticks; past the newest one it simulates a new tick. */
  step(dir) {
    if (this.playing) this.pause()
    const last = this.sim.history.length - 1
    const at = this.cursor ?? last
    if (dir > 0 && at === last) {
      this.cursor = null
      this.sim.tick()
      this.trackBest()
    } else {
      const to = Math.max(0, Math.min(last, at + dir))
      this.cursor = to === last ? null : to
    }
    this.emit()
  }
  seek(index) {
    this.playing = false
    this.acc = 0
    this.cursor = index >= this.sim.history.length - 1 ? null : Math.max(0, index)
    this.emit()
  }
  reset(angle) {
    this.takeOver()
    this.cursor = null
    this.acc = 0
    this.sim.reset(angle)
    this.playing = true
    this.emit()
  }
  push(dir) {
    if (dir) {
      this.commit()
      if (!this.playing) {
        this.playing = true
        this.emit()
      }
    }
    this.sim.setPush(dir)
  }
  grab(point) {
    if (point && !this.sim.grab) {
      this.commit()
      this.playing = true
      this.emit()
    }
    this.sim.grab = point
  }
  setTarget(x) {
    this.commit()
    this.sim.target = Math.round(Math.max(-5, Math.min(5, x)) * 20) / 20
    this.dirty = 1
    this.listeners.forEach((f) => f())
    this.version += 1
  }
  setParams(params) {
    this.commit()
    this.sim.params = params
    this.emit()
  }
  setPlant(patch) {
    this.commit()
    Object.assign(this.sim.plant, patch)
    this.emit()
  }
  setFilter(f) {
    this.sim.filter = f
    this.emit()
  }
  setAssist(on) {
    this.sim.assist = on
    this.emit()
  }
  setSpeed(v) {
    this.speed = v
    this.emit()
  }
  setHover(v) {
    this.hover = v
    this.dirty = Math.max(this.dirty, 0.05)
  }
}
