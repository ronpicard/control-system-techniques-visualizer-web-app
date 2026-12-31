import { useEffect, useRef } from 'react'
import { TICK } from '../sim/physics.js'
import { SPEEDS } from './engine.js'
import { Icon } from './icons.jsx'

/** Hold-to-push button. Works with mouse, touch and keyboard, and always lets go. */
export function Push({ engine, dir, manual }) {
  const stop = () => engine.push(0)
  return (
    <button
      type="button" className={`push ${dir < 0 ? 'pl' : 'pr'}`} aria-label={`${manual ? 'Drive' : 'Shove'} the cart ${dir < 0 ? 'left' : 'right'}`}
      onPointerDown={(e) => { if (e.button > 0) return; e.currentTarget.setPointerCapture?.(e.pointerId); engine.push(dir) }}
      onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onBlur={stop} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); e.stopPropagation(); engine.push(dir) } }}
      onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stop() } }}
    >
      {dir < 0 && <Icon name="left" />}<span>{manual ? (dir < 0 ? 'Left' : 'Right') : 'Push'}</span>{dir > 0 && <Icon name="right" />}
    </button>
  )
}

/** Repeats while held, so you can walk through time. */
function StepButton({ engine, dir }) {
  const t = useRef(0)
  const stop = () => {
    clearTimeout(t.current)
    clearInterval(t.current)
  }
  useEffect(() => stop, [])
  return (
    <button
      type="button" className="icon" aria-label={dir < 0 ? 'Step back' : 'Step forward'} title={dir < 0 ? 'Step back  ,' : 'Step forward  .'}
      onPointerDown={(e) => { if (e.button > 0) return; t.current = setTimeout(() => { t.current = setInterval(() => engine.step(dir), 40) }, 350) }}
      onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onClick={() => engine.step(dir)}
    >
      <Icon name={dir < 0 ? 'back' : 'forward'} />
    </button>
  )
}
export function Buttons({ engine }) {
  return (
    <>
      <button type="button" className="icon" aria-label="Restart" title="Restart  R" onClick={() => engine.reset()}><Icon name="restart" /></button>
      <StepButton engine={engine} dir={-1} />
      <button type="button" className="icon play" aria-label={engine.playing ? 'Pause' : 'Play'} title="Play or pause  Space" onClick={() => engine.toggle()}><Icon name={engine.playing ? 'pause' : 'play'} /></button>
      <StepButton engine={engine} dir={1} />
    </>
  )
}

/** Scrub through the last 15 seconds. Playing from the past starts a new future there. */
export function Scrubber({ engine }) {
  const input = useRef(null)
  const out = useRef(null)
  useEffect(
    () =>
      engine.addView((v, tell) => {
        if (!tell && !v.paused) return
        const max = v.history.length - 1
        input.current.max = max
        input.current.value = v.end
        input.current.style.setProperty('--p', `${max ? (v.end / max) * 100 : 100}%`)
        out.current.textContent = `${v.frame.t.toFixed(2)} s`
        input.current.setAttribute('aria-valuetext', `${((v.end - max) * TICK).toFixed(2)} seconds from latest`)
      }),
    [engine],
  )
  return (
    <div className="scrub">
      <input ref={input} type="range" min="0" max="1" step="1" defaultValue="1" aria-label="Scrub through recorded time" onInput={(e) => engine.seek(Number(e.target.value))} />
      <output ref={out}>0.00 s</output>
      <label className="speed">
        <span className="sr">Speed</span>
        <select value={engine.speed} onChange={(e) => engine.setSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
        </select>
      </label>
    </div>
  )
}
