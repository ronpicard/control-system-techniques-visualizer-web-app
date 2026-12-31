import { useEffect, useRef, useState } from 'react'
import { StageView } from '../render/stage.js'
import { MODE } from '../sim/modes.js'
import { wrapAngle } from '../sim/physics.js'
import { useMedia, useSize } from './hooks.js'
import { Icon } from './icons.jsx'

const DEG = 180 / Math.PI
const signed = (v, d) => `${v < -(0.5 / 10 ** d) ? '−' : ' '}${Math.abs(v).toFixed(d)}`

/** One plain phrase for what the machine is doing. */
export function status(f, mode) {
  const lean = Math.abs(wrapAngle(f.s[2]))
  if (f.grabbed) return ['Held by you', 'shove']
  if (f.d) return ['Shoved', 'shove']
  if (f.phase === 'swing') return ['Swinging back up', 'busy']
  if (lean > 1.25 || (mode === 'manual' && f.t > 0 && f.upright === 0)) return ['Fallen', 'shove']
  if (mode === 'manual') return [`Upright ${f.upright.toFixed(1)} s`, 'busy']
  if (f.settled) return [f.settleTime > 0.2 ? `Settled in ${f.settleTime.toFixed(1)} s` : 'Settled', 'good']
  return ['Balancing', 'busy']
}

export function Stage({ engine, mode }) {
  const box = useRef(null)
  const canvas = useRef(null)
  const view = useRef(null)
  const hud = useRef({})
  const drag = useRef(null)
  const [hint, setHint] = useState(true)
  const [fallen, setFallen] = useState(false)
  const reduced = useMedia('(prefers-reduced-motion: reduce)')
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  if (reduced) engine.demo = false
  const m = MODE[mode]

  if (!view.current && canvas.current) view.current = new StageView(canvas.current)
  useSize(box, (w, h) => {
    view.current?.resize(w, h)
    engine.dirty = 1
  })
  useEffect(() => {
    view.current = new StageView(canvas.current)
    const r = box.current.getBoundingClientRect()
    view.current.resize(r.width, r.height)
    return engine.addView((v, tell) => {
      const { sim, frame } = v
      view.current.draw({
        frame, history: v.history, end: v.end, mix: v.mix, mode: sim.mode, plant: sim.plant, target: sim.target,
        dt: v.dt, reduced: reducedRef.current, paused: v.paused,
      })
      if (!tell && !v.paused) return
      const h = hud.current
      const [label, tone] = status(frame, sim.mode)
      h.status.textContent = label
      h.chip.dataset.tone = tone
      h.th.textContent = signed(wrapAngle(frame.s[2]) * DEG, 1)
      h.x.textContent = signed(frame.s[0], 2)
      h.f.textContent = signed(frame.F, 0)
      if (h.timer) h.timer.textContent = frame.upright.toFixed(1)
      if (h.best) h.best.textContent = v.best.toFixed(1)
      setFallen(sim.mode === 'manual' && frame.t > 0 && frame.upright === 0)
    })
  }, [engine])

  const at = (e) => {
    const r = canvas.current.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const down = (e) => {
    if (e.button > 0 || drag.current) return
    const [px, py] = at(e)
    const kind = view.current.hit(px, py, e.pointerType === 'touch')
    if (!kind) return
    e.preventDefault()
    canvas.current.setPointerCapture?.(e.pointerId)
    drag.current = { kind, id: e.pointerId, px, py }
    setHint(false)
    move(e)
  }
  const move = (e) => {
    const [px, py] = at(e)
    const d = drag.current
    if (!d) {
      if (e.pointerType === 'mouse') canvas.current.style.cursor = view.current.hit(px, py, false) ? 'grab' : 'default'
      return
    }
    if (d.id !== e.pointerId) return
    canvas.current.style.cursor = 'grabbing'
    const w = view.current.toWorld(px, py)
    if (d.kind === 'bob') engine.grab(w)
    else engine.setTarget(w.x)
  }
  const up = (e) => {
    if (drag.current && drag.current.id === e.pointerId) {
      if (drag.current.kind === 'bob') engine.grab(null)
      drag.current = null
      canvas.current.style.cursor = 'default'
    }
  }
  // On touch, claim the gesture only when it starts on something draggable, so the page can still scroll.
  useEffect(() => {
    const el = canvas.current
    const f = (e) => {
      const r = el.getBoundingClientRect()
      const t = e.touches[0]
      if (drag.current || view.current.hit(t.clientX - r.left, t.clientY - r.top, true)) e.preventDefault()
    }
    el.addEventListener('touchstart', f, { passive: false })
    return () => el.removeEventListener('touchstart', f)
  }, [])

  const put = (k) => (el) => {
    hud.current[k] = el
  }
  return (
    <div className="stage" ref={box}>
      <canvas
        ref={canvas} id={`${mode}-cv`} className="stage-canvas" role="img"
        aria-label={`Inverted pendulum on a cart, controlled by ${m.name}. Drag the brass bob to disturb it, or drag the blue marker to move the target.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
      />
      <div className="stage-title">
        <h2>{m.name}</h2>
        <p>{m.tag}</p>
        <span className="chip" ref={put('chip')} data-tone="busy"><i /><b ref={put('status')}>Balancing</b></span>
      </div>
      <dl className="hud" id={`${mode}-st`} aria-hidden="true">
        <div><dt>θ</dt><dd><b ref={put('th')}>0.0</b><i>°</i></dd></div>
        <div><dt>x</dt><dd><b ref={put('x')}>0.00</b><i>m</i></dd></div>
        <div><dt>F</dt><dd><b ref={put('f')}>0</b><i>N</i></dd></div>
      </dl>
      {mode === 'manual' && (
        <div className="score">
          <span><b ref={put('timer')}>0.0</b> s</span>
          <small>best <b ref={put('best')}>{engine.best.toFixed(1)}</b> s</small>
          {fallen && <button type="button" className="primary" onClick={() => engine.reset()}><Icon name="stand" /> Stand it up</button>}
        </div>
      )}
      {hint && <p className="stage-hint">{mode === 'manual' ? 'Push the cart under the falling bob' : 'Grab the brass bob and flick it'}</p>}
    </div>
  )
}
