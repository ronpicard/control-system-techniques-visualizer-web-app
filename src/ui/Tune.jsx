import { useEffect, useRef, useState } from 'react'
import { drawTrials } from '../render/plots.js'
import { autotune } from '../sim/autotune.js'
import { defaults, MODE, PLANT_PARAMS } from '../sim/modes.js'
import { Plot } from './Plot.jsx'
import { Slider } from './Slider.jsx'

const TARGET = { key: 'target', label: 'Cart target', min: -5, max: 5, step: 0.05, digits: 2, unit: 'm', help: 'Or drag the blue marker under the rail.' }
const clean = (n) => String(+n.toFixed(3))

/** Runs the grid search in short slices so the page stays smooth, and shows every trial. */
export function useAutotune(engine) {
  const [run, setRun] = useState(null)
  const timer = useRef(0)
  const cancel = () => {
    clearTimeout(timer.current)
    setRun(null)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  const start = () => {
    clearTimeout(timer.current)
    const { sim } = engine
    const mode = sim.mode
    const before = { ...sim.params }
    const search = autotune(mode, before, { ...sim.plant }, { filter: sim.filter })
    const traces = []
    const slice = () => {
      const until = performance.now() + 9
      let last = null
      do {
        const n = search.next()
        if (n.done) break
        last = n.value
        if (last.trace.length > 60 && traces.length < 160) traces.push(last.trace)
      } while (performance.now() < until)
      if (last) {
        const finished = last.done === last.total
        setRun({ mode, before, done: last.done, total: last.total, start: last.start, score: last.best.score, params: last.best.params, trace: last.best.trace, traces: [...traces], finished })
        if (finished) {
          engine.setParams(last.best.params)
          engine.reset()
          return
        }
      }
      timer.current = setTimeout(slice, 0)
    }
    slice()
  }
  return { run, start, cancel }
}

function TuneResult({ run, mode, onUndo }) {
  const changed = MODE[mode].params.filter((p) => run.params[p.key] !== run.before[p.key])
  return (
    <section className="autotune" aria-label="Auto-tune result">
      <div className="progress" role="progressbar" aria-label="Auto-tune progress" aria-valuemin={0} aria-valuemax={run.total} aria-valuenow={run.done}>
        <i style={{ transform: `scaleX(${run.done / run.total})` }} />
      </div>
      <p className="fine"><b>{run.done.toLocaleString('en-US')}</b> of {run.total.toLocaleString('en-US')} settings tried on the nonlinear lab</p>
      <Plot
        title="Lean in every trial (°)" className="trials" deps={[run]}
        draw={(c, w, h) => drawTrials(c, w, h, { traces: run.traces, best: run.trace })}
      />
      {run.finished && (
        <>
          <p className="tuned" role="status">
            {changed.length
              ? <>Cost {Number.isFinite(run.start) ? run.start.toFixed(2) : 'fell over'} → <b>{run.score.toFixed(2)}</b></>
              : 'Nothing in the grid beat your setting.'}
          </p>
          {changed.length > 0 && (
            <ul className="changes">
              {changed.map((p) => <li key={p.key}><span>{p.label}</span>{clean(run.before[p.key])} → <b>{clean(run.params[p.key])}</b></li>)}
            </ul>
          )}
          <p className="fine">Each trial starts leaning 11°, is shoved at 3 s, and pays for lean, distance, force and jerky force. Best for this test, not for every job.</p>
          {changed.length > 0 && <button type="button" onClick={onUndo}>Put my setting back</button>}
        </>
      )}
    </section>
  )
}

export function Tune({ engine, mode, tuner }) {
  const { sim } = engine
  const m = MODE[mode]
  const set = (key, v) => engine.setParams({ ...sim.params, [key]: v })
  const run = tuner.run?.mode === mode ? tuner.run : null
  const busy = run && !run.finished
  const changed = m.params.some((p) => sim.params[p.key] !== p.def)
  return (
    <div className="pane tune">
      {m.params.length > 0 && (
        <section>
          <h3>Controller</h3>
          {mode === 'kf' && (
            <div className="segmented" role="group" aria-label="Kalman filter type">
              {[['ekf', 'EKF', 'Extended'], ['ukf', 'UKF', 'Unscented']].map(([id, s, long]) => (
                <button key={id} type="button" aria-pressed={sim.filter === id} title={`${long} Kalman filter`} onClick={() => engine.setFilter(id)}>{s}</button>
              ))}
            </div>
          )}
          {m.params.map((p) => <Slider key={`${mode}-${p.key}`} id={`${mode}-${p.key}`} spec={p} value={sim.params[p.key]} onChange={(v) => set(p.key, v)} />)}
          <div className="row">
            <button type="button" className="primary" onClick={busy ? tuner.cancel : tuner.start}>{busy ? 'Stop tuning' : 'Auto-tune'}</button>
            <button type="button" disabled={!changed} onClick={() => { tuner.cancel(); engine.setParams(defaults(mode)) }}>Defaults</button>
          </div>
          {run && <TuneResult run={run} mode={mode} onUndo={() => { engine.setParams(run.before); tuner.cancel() }} />}
        </section>
      )}
      <section>
        <h3>The machine</h3>
        {mode !== 'manual' && <Slider id="target" spec={TARGET} value={sim.target} onChange={(v) => engine.setTarget(v)} />}
        {PLANT_PARAMS.map((p) => <Slider key={p.key} id={`plant-${p.key}`} spec={p} value={sim.plant[p.key]} onChange={(v) => engine.setPlant({ [p.key]: v })} />)}
        {mode !== 'manual' && (
          <label className="toggle">
            <input type="checkbox" checked={sim.assist} onChange={(e) => engine.setAssist(e.target.checked)} />
            <span>Swing-up helper<small>Pumps a fallen pole back up, then hands over to the controller.</small></span>
          </label>
        )}
        <p className="fine">Fixed: cart 2 kg, rod 1.5 m and massless, gravity 9.81 m/s².</p>
      </section>
    </div>
  )
}
