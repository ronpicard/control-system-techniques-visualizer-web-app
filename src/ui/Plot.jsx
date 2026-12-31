import { useEffect, useRef } from 'react'
import { useSize } from './hooks.js'

/** A canvas that redraws when its size or data changes. */
export function Plot({ draw, deps, label, className = '', id, title }) {
  const box = useRef(null)
  const canvas = useRef(null)
  const size = useRef([0, 0])
  const latest = useRef(draw)
  latest.current = draw
  const paint = () => {
    const [w, h] = size.current
    if (w > 8 && h > 8) latest.current(canvas.current, w, h)
  }
  useSize(box, (w, h) => {
    size.current = [w, h]
    paint()
  })
  useEffect(paint, deps)
  return (
    <figure className={`plot-slot ${className}`}>
      {title && <figcaption className="plot-title">{title}</figcaption>}
      <div className="plot-box" ref={box}>
        <canvas ref={canvas} id={id} role="img" aria-label={label || title} />
      </div>
    </figure>
  )
}

/** A canvas redrawn by the engine on every animation frame. */
export function LivePlot({ engine, make, label, className = '', id, title }) {
  const box = useRef(null)
  const canvas = useRef(null)
  const size = useRef([0, 0])
  const latest = useRef(make)
  latest.current = make
  useSize(box, (w, h) => {
    size.current = [w, h]
    engine.dirty = 1
  })
  useEffect(
    () =>
      engine.addView((view) => {
        const [w, h] = size.current
        if (w > 8 && h > 8) latest.current(canvas.current, w, h, view)
      }),
    [engine],
  )
  return (
    <figure className={`plot-slot ${className}`}>
      {title && <figcaption className="plot-title">{title}</figcaption>}
      <div className="plot-box" ref={box}>
        <canvas ref={canvas} id={id} role="img" aria-label={label || title} />
      </div>
    </figure>
  )
}
