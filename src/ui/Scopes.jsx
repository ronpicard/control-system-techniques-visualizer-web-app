import { useEffect, useMemo, useRef } from 'react'
import { GUTTER, SCOPES, ScopeView, WINDOW, windowStart } from '../render/scope.js'
import { useSize } from './hooks.js'

const fmt = (v, d) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : `${v < -(0.5 / 10 ** d) ? '−' : ''}${Math.abs(v).toFixed(d)}`)

function Strip({ engine, spec, id, last }) {
  const box = useRef(null)
  const canvas = useRef(null)
  const values = useRef([])
  const view = useMemo(() => ({ current: null }), [spec])
  const size = useRef([0, 0])
  useSize(box, (w, h) => {
    size.current = [w, h]
    engine.dirty = 1
  })
  useEffect(() => {
    view.current = new ScopeView(canvas.current, spec)
    return engine.addView((v, tell) => {
      const [w, h] = size.current
      if (w < 8 || h < 8) return
      view.current.resize(w, h)
      view.current.draw({ history: v.history, end: v.end, now: v.now, dt: v.dt, hover: v.hover, last })
      if (!tell && !v.paused && v.hover === null) return
      let f = v.frame
      if (v.hover !== null) {
        const t = windowStart(v.now) + WINDOW * v.hover
        const i = v.end - Math.round((v.frame.t - t) * 60)
        f = i >= 0 && i <= v.end ? v.history[i] : null
      }
      spec.series.forEach((s, i) => {
        if (values.current[i]) values.current[i].textContent = f ? fmt(s.get(f), spec.digits) : '–'
      })
    })
  }, [engine, spec, last, view])
  const hover = (e) => {
    const r = canvas.current.getBoundingClientRect()
    const k = (e.clientX - r.left - GUTTER) / (r.width - GUTTER - 8)
    engine.setHover(k >= 0 && k <= 1 ? k : null)
  }
  return (
    <figure className={`strip plot-slot strip-${spec.key}`} onPointerMove={hover} onPointerLeave={() => engine.setHover(null)}>
      <figcaption>
        <span className="plot-title">{spec.title}{spec.unit && ` (${spec.unit})`}</span>
        <span className={`legend ${spec.series.length > 1 ? 'multi' : ''}`}>
          {spec.series.map((s, i) => (
            <span key={s.name} style={{ '--c': s.colour }} className={s.dash ? 'dashed' : s.dots ? 'dotted' : ''}>
              <i />{spec.series.length > 1 && <em>{s.name}</em>}<b ref={(el) => { values.current[i] = el }}>0</b>
            </span>
          ))}
        </span>
      </figcaption>
      <div className="plot-box" ref={box}>
        <canvas ref={canvas} id={id} role="img" aria-label={`${spec.title} over the last ${WINDOW} seconds`} />
      </div>
    </figure>
  )
}

export function Scopes({ engine, mode, columns = 1 }) {
  const specs = SCOPES[mode]
  return (
    <div className={`scopes n${specs.length}`}>
      {specs.map((s, i) => (
        <Strip key={`${mode}-${s.key}`} engine={engine} spec={s} id={`${mode}-g${i + 1}`} last={i >= specs.length - columns} />
      ))}
    </div>
  )
}
