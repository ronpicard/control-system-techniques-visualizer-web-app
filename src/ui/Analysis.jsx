import { useEffect, useMemo, useState } from 'react'
import { CloudView, drawBode, drawFuzzy, drawMembership, drawPlan, drawPoles, PhaseView } from '../render/plots.js'
import { bode, margins, poles } from '../sim/analysis.js'
import { CONTROLLERS } from '../sim/controllers.js'
import { LivePlot, Plot } from './Plot.jsx'

const SIGNATURE = {
  pf: { title: 'Particle cloud', id: 'pf-particles-cv', note: 'Each dot is one guess. White cross: truth. Ring: the weighted average the controller uses.' },
  mpc: { title: 'Planned force (N)', id: 'mpc-plan-cv', note: 'Gold is applied now. The rest is thrown away and planned again next tick.' },
  fz: { title: 'Rule table', id: 'fz-rules-cv', note: 'Lit cells are firing. The white marker is the blended force.' },
}
const PHASE = { title: 'Phase portrait', note: 'Arrows show where gravity alone would carry it. The controller bends the path to the centre.' }

/** The one plot that best explains each method. */
export function Signature({ engine, mode, note = true }) {
  const spec = SIGNATURE[mode] || { ...PHASE, id: `${mode}-phase` }
  const make = useMemo(() => {
    if (mode === 'pf') {
      const v = new CloudView()
      return (c, w, h, view) => v.draw(c, w, h, view)
    }
    if (mode === 'mpc') return (c, w, h, { frame, sim }) => drawPlan(c, w, h, { frame, params: sim.params })
    if (mode === 'fz') return (c, w, h, { frame, sim }) => drawFuzzy(c, w, h, { info: frame.info, F: frame.phase === 'swing' ? 0 : frame.F, params: sim.params })
    const v = new PhaseView()
    return (c, w, h, view) => v.draw(c, w, h, { ...view, mode, params: view.sim.params, plant: view.sim.plant })
  }, [mode])
  return (
    <div className="signature">
      <LivePlot key={spec.id} engine={engine} make={make} title={spec.title} id={spec.id} className={`sig-${mode}`} />
      {note && <p className="fine">{spec.note}</p>}
    </div>
  )
}

const wrap = (n) => (n < 0 ? `−${Math.abs(n).toFixed(1)}` : n.toFixed(1))
function poleText(ps) {
  const moving = ps.filter((p) => Math.hypot(p.re, p.im) > 1e-6)
  const bad = moving.filter((p) => p.re > 1e-6)
  if (bad.length) {
    const worst = Math.max(...bad.map((p) => p.re))
    return `Unstable. A pole at +${worst.toFixed(2)} doubles any error every ${(Math.LN2 / worst).toFixed(2)} s.`
  }
  const slow = Math.max(...moving.map((p) => p.re))
  const osc = moving.filter((p) => p.im > 1e-3).sort((a, b) => b.re - a.re)[0]
  const z = osc ? -osc.re / Math.hypot(osc.re, osc.im) : null
  return `Stable. The slowest pole, ${wrap(slow)}, settles in about ${(4 / -slow).toFixed(1)} s (four time constants).${z !== null ? ` The least damped pair has ζ = ${Math.min(...moving.filter((p) => p.im > 1e-3).map((p) => -p.re / Math.hypot(p.re, p.im))).toFixed(2)}.` : ''}`
}
const db = (v) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)} dB`

function Linear({ engine, mode, lin }) {
  const { plant } = engine.sim
  const key = JSON.stringify([lin.g.map((v) => +v.toFixed(3)), lin.gi, plant])
  const data = useMemo(() => {
    const open = !lin.gi && lin.g.every((v) => v === 0)
    return { open, p: poles(plant, lin), b: { ...bode(plant, lin), margins: open ? null : margins(plant, lin) } }
  }, [key])
  const m = data.b.margins
  return (
    <>
      <section>
        <Plot title="Poles (s-plane)" id={`${mode}-poles`} className="poles" deps={[data]} draw={(c, w, h) => drawPoles(c, w, h, data.p)} label={`Closed-loop poles. ${poleText(data.p)}`} />
        <p>{data.open ? <>No controller, so these are the bare machine's poles. </> : null}{poleText(data.p)}</p>
      </section>
      <section>
        <Plot title={data.open ? 'Bode plot, force to angle' : 'Bode plot, loop gain'} id={`${mode}-bode`} className="bode" deps={[data]} draw={(c, w, h) => drawBode(c, w, h, data.b)} />
        {m && (
          <>
            <dl className="facts">
              <div><dt>Phase margin</dt><dd>{m.pm === null ? '–' : `${m.pm.toFixed(0)}°`}</dd></div>
              <div><dt>Delay it survives</dt><dd>{m.delay && m.stable ? `${(m.delay * 1000).toFixed(0)} ms` : '–'}</dd></div>
              <div><dt>Gain can rise</dt><dd>{m.stable ? (m.up === Infinity ? 'no limit' : db(m.up)) : '–'}</dd></div>
              <div><dt>Gain can fall</dt><dd>{m.stable ? (m.down === -Infinity ? 'no limit' : db(m.down)) : '–'}</dd></div>
            </dl>
            <p>{m.stable
              ? 'Falling machines need a minimum gain as well as a maximum: weaken the loop past the lower margin and gravity wins.'
              : 'This loop is unstable, so its margins mean nothing yet. Move the poles left first.'}
            {' '}Horizontal axis in rad/s, loop cut at the motor, linearised about upright.</p>
          </>
        )}
        {data.open && <p>Horizontal axis in rad/s. Above about 3 rad/s, the pole's own falling rate, the response drops at 40 dB per decade. No steady wiggle holds it up at any frequency. It needs feedback.</p>}
      </section>
    </>
  )
}

export function Analysis({ engine, mode, signature }) {
  const { sim } = engine
  const [, tick] = useState(0)
  // MRAC's gains move, so its poles do too. Twice a second is plenty.
  useEffect(() => {
    if (mode !== 'mrac' && mode !== 'fz') return undefined
    const t = setInterval(() => tick((n) => n + 1), mode === 'fz' ? 100 : 500)
    return () => clearInterval(t)
  }, [mode])
  const frame = sim.frame
  const lin = CONTROLLERS[mode].linear(sim.params, { b: sim.plant.b }, mode === 'mrac' ? frame.mem : undefined)
  return (
    <div className="pane analysis">
      {(signature || mode === 'bb') && <section><Signature engine={engine} mode={mode} /></section>}
      {mode === 'fz' && (
        <section>
          <Plot title="Lean θ, fuzzified" className="member" id="fz-mf-theta" deps={[frame, sim.params]} draw={(c, w, h) => drawMembership(c, w, h, { value: frame.info.th || 0, width: sim.params.tw })} />
          <Plot title="Swing rate θ̇, fuzzified" className="member" id="fz-mf-rate" deps={[frame, sim.params]} draw={(c, w, h) => drawMembership(c, w, h, { value: frame.info.w || 0, width: sim.params.dw })} />
          <p className="fine">NB negative big, NS negative small, ZE zero, PS positive small, PB positive big. Positive leans right.</p>
        </section>
      )}
      {mode === 'mrac' && <p className="fine">Computed from the gains it has learned so far. Shove it and watch the poles move left.</p>}
      {mode === 'mpc' && <p className="fine">Near upright and away from its limits, MPC with this terminal cost behaves like the LQR below.</p>}
      {mode === 'fz' && <p className="fine">Fuzzy control is nonlinear. These use its slope at the centre of the rule table.</p>}
      {mode === 'pf' || mode === 'kf' ? <p className="fine">For the LQR alone, assuming a perfect estimate. The filter's lag eats into these margins.</p> : null}
      {lin
        ? <Linear engine={engine} mode={mode} lin={lin} />
        : <section><h3>No poles, no Bode plot</h3><p>Bang-bang has no gain to linearise: its output jumps between −F, 0 and +F. Judge it on the phase portrait instead. The state runs to the line <span className="nowrap">s = 0</span>, then slides along it to the centre at rate λ.</p></section>}
    </div>
  )
}
