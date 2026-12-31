import { useEffect, useMemo, useState } from 'react'
import { drawBode, drawChart, drawFuzzy, drawMembership, drawPoles, line, text } from '../render/plots.js'
import { alpha, C, fit, MONO, SANS } from '../render/theme.js'
import { bode } from '../sim/analysis.js'
import { CONTROLLERS, fuzzyInfer, MPC_DT } from '../sim/controllers.js'
import { systematic } from '../sim/estimators.js'
import { fuse, race, run, shovePeaks } from '../sim/experiments.js'
import { lqr } from '../sim/lqr.js'
import { defaults, MODE } from '../sim/modes.js'
import { linearise, NOMINAL } from '../sim/physics.js'
import { createRng } from '../sim/rng.js'
import { Plot } from '../ui/Plot.jsx'
import { Slider } from '../ui/Slider.jsx'

const DEG = 180 / Math.PI
const th = (t) => t.map((p) => [p.t, p.th])
const force = (t) => t.map((p) => [p.t, p.F])
const Key = ({ items }) => (
  <p className="key">{items.map(([colour, label, dash]) => <span key={label} className={dash ? 'dashed' : ''} style={{ '--c': colour }}><i />{label}</span>)}</p>
)

// ------------------------------------------------------------------ 1. The loop
function box(c, x, y, w, h, title, sub, colour) {
  c.fillStyle = '#12141a'
  c.strokeStyle = colour
  c.lineWidth = 1.5
  c.beginPath()
  c.roundRect(x, y, w, h, 7)
  c.fill()
  c.stroke()
  text(c, title, x + w / 2, y + h / 2 - 8, { align: 'center', colour: C.text, font: `600 13px ${SANS}` })
  text(c, sub, x + w / 2, y + h / 2 + 10, { align: 'center', font: `11px ${SANS}` })
}
function arrow(c, pts, colour) {
  c.strokeStyle = colour
  c.lineWidth = 1.8
  c.lineJoin = 'round'
  c.beginPath()
  pts.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y))
  c.stroke()
  const [x1, y1] = pts[pts.length - 2]
  const [x2, y2] = pts[pts.length - 1]
  const a = Math.atan2(y2 - y1, x2 - x1)
  c.fillStyle = colour
  c.beginPath()
  c.moveTo(x2, y2)
  c.lineTo(x2 - 9 * Math.cos(a - 0.4), y2 - 9 * Math.sin(a - 0.4))
  c.lineTo(x2 - 9 * Math.cos(a + 0.4), y2 - 9 * Math.sin(a + 0.4))
  c.fill()
}
export function LoopFigure() {
  const draw = (canvas, w, h) => {
    const c = fit(canvas, w, h)
    if (!c) return
    c.clearRect(0, 0, w, h)
    const sum = (x, y) => {
      c.strokeStyle = C.text
      c.lineWidth = 1.5
      c.beginPath()
      c.arc(x, y, 14, 0, 7)
      c.stroke()
      text(c, '−', x, y + 1, { align: 'center', colour: C.text, font: `600 16px ${MONO}` })
    }
    if (w > 520) {
      const y = h * 0.34
      const bh = 58
      const u = w / 100
      box(c, 0 + 1, y - bh / 2, 17 * u, bh, 'Reference', 'θ = 0, x = target', C.target)
      sum(24 * u, y)
      box(c, 33 * u, y - bh / 2, 21 * u, bh, 'Controller', 'decides a force', C.motor)
      box(c, 65 * u, y - bh / 2, 21 * u, bh, 'Plant', 'cart, pole, gravity', C.text)
      box(c, 49 * u, h - bh - 4, 21 * u, bh, 'Sensor', 'measures, with noise', C.estimate)
      arrow(c, [[17 * u, y], [24 * u - 15, y]], C.target)
      arrow(c, [[24 * u + 15, y], [33 * u - 1, y]], C.shove)
      arrow(c, [[54 * u, y], [65 * u - 1, y]], C.motor)
      arrow(c, [[86 * u, y], [w - 2, y]], C.text)
      arrow(c, [[93 * u, y], [93 * u, h - bh / 2 - 4], [70 * u + 1, h - bh / 2 - 4]], C.text)
      arrow(c, [[49 * u, h - bh / 2 - 4], [24 * u, h - bh / 2 - 4], [24 * u, y + 15]], C.estimate)
      text(c, 'error', 28.5 * u, y - 14, { align: 'center', colour: C.shove, font: `600 11px ${SANS}` })
      text(c, 'force', 59.5 * u, y - 14, { align: 'center', colour: C.motor, font: `600 11px ${SANS}` })
      text(c, 'state', w - 2, y - 14, { align: 'right', colour: C.text, font: `600 11px ${SANS}` })
      text(c, 'measured', 26 * u, h - bh / 2 - 16, { colour: C.estimate, font: `600 11px ${SANS}` })
    } else {
      const bw = Math.min(170, w * 0.52)
      const x = 44
      const bh = 46
      const g = (h - 4 * bh - 28 - 8) / 4
      const cx = x + bw / 2
      let y = 2
      box(c, x, y, bw, bh, 'Reference', 'θ = 0, x = target', C.target)
      y += bh
      arrow(c, [[cx, y], [cx, y + g - 1]], C.target)
      const sy = y + g + 14
      sum(cx, sy)
      y = sy + 14
      arrow(c, [[cx, y], [cx, y + g - 1]], C.shove)
      text(c, 'error', cx + 8, y + g / 2, { colour: C.shove, font: `600 11px ${SANS}` })
      y += g
      box(c, x, y, bw, bh, 'Controller', 'decides a force', C.motor)
      y += bh
      arrow(c, [[cx, y], [cx, y + g - 1]], C.motor)
      text(c, 'force', cx + 8, y + g / 2, { colour: C.motor, font: `600 11px ${SANS}` })
      y += g
      box(c, x, y, bw, bh, 'Plant', 'cart, pole, gravity', C.text)
      y += bh
      arrow(c, [[cx, y], [cx, y + g - 1]], C.text)
      text(c, 'state', cx + 8, y + g / 2, { colour: C.text, font: `600 11px ${SANS}` })
      y += g
      box(c, x, y, bw, bh, 'Sensor', 'measures, with noise', C.estimate)
      arrow(c, [[x, y + bh / 2], [14, y + bh / 2], [14, sy], [cx - 15, sy]], C.estimate)
    }
  }
  return <Plot className="fig loop" deps={[]} draw={draw} label="Block diagram: reference minus measurement gives the error, the controller turns it into a force, the plant moves, and the sensor feeds the result back." />
}

// ----------------------------------------------------------------- 2. Poles
const RE = { key: 're', label: 'Real part', min: -4, max: 1.5, step: 0.1, digits: 1, help: 'How fast it decays (negative) or grows (positive).' }
const IM = { key: 'im', label: 'Imaginary part', min: 0, max: 12, step: 0.1, digits: 1, help: 'How fast it rocks, in rad/s.' }
export function PoleFigure() {
  const [re, setRe] = useState(-1)
  const [im, setIm] = useState(5)
  const pts = Array.from({ length: 241 }, (_, i) => {
    const t = i / 60
    return [t, Math.exp(re * t) * Math.cos(im * t)]
  })
  const env = [1, -1].map((s) => pts.map(([t]) => [t, s * Math.exp(re * t)]))
  const zeta = im || re ? -re / Math.hypot(re, im) : 0
  const word = re > 0 ? 'Unstable: it grows' : re === 0 ? 'On the edge: it neither grows nor dies' : im === 0 ? 'Stable: it slides home without rocking' : 'Stable: it rocks as it dies away'
  return (
    <>
      <div className="fig-pair">
        <Plot title="Where the poles are" deps={[re, im]} draw={(c, w, h) => drawPoles(c, w, h, im ? [{ re, im }, { re, im: -im }] : [{ re, im: 0 }])} />
        <Plot
          title="What that motion looks like" deps={[re, im]}
          draw={(c, w, h) => drawChart(c, w, h, {
            x: [0, 4], y: [-1.5, 1.5], xlabel: 'seconds', yTicks: 1,
            series: [{ pts: env[0], colour: C.muted, width: 1, dash: [4, 4] }, { pts: env[1], colour: C.muted, width: 1, dash: [4, 4] }, { pts, colour: re > 0 ? C.shove : C.motor }],
          })}
        />
      </div>
      <div className="fig-controls">
        <Slider id="fig-re" spec={RE} value={re} onChange={setRe} />
        <Slider id="fig-im" spec={IM} value={im} onChange={setIm} />
      </div>
      <p className="readout" role="status">{word}. ζ = {zeta.toFixed(2)}{re < 0 ? `, time constant ${(1 / -re).toFixed(2)} s` : ''}.</p>
    </>
  )
}

// ----------------------------------------------------------------- 3. Bode
export function BodeFigure() {
  const b = useMemo(() => bode(NOMINAL, CONTROLLERS.lqr.linear(defaults('lqr'), { b: NOMINAL.b })), [])
  return <Plot className="fig tall" title="This app's LQR loop, cut at the motor" deps={[b]} draw={(c, w, h) => drawBode(c, w, h, b)} />
}

// ----------------------------------------------------------------- 4. PID
export function PidFigure() {
  const t = useMemo(() => {
    const base = { kp: 120, pull: 0 }
    return [
      run('pid', { params: { ...base, ki: 0, kd: 0 }, seconds: 5 }),
      run('pid', { params: { ...base, ki: 0, kd: 24 }, seconds: 5 }),
      run('pid', { params: { ...base, ki: 30, kd: 24 }, seconds: 5 }),
    ]
  }, [])
  return (
    <>
      <Plot
        className="fig" title="Lean after an 11° start (°)" deps={[t]}
        draw={(c, w, h) => drawChart(c, w, h, {
          x: [0, 5], y: [-12, 12], xlabel: 'seconds', yTicks: 5,
          series: [{ pts: th(t[0]), colour: C.muted, width: 1.5 }, { pts: th(t[1]), colour: C.target, dash: [6, 4] }, { pts: th(t[2]), colour: C.motor, width: 2.6 }],
        })}
      />
      <Key items={[[C.muted, 'P only: rings'], [C.target, 'P + D: calm, but creeps off', 1], [C.motor, 'P + I + D: friction beaten']]} />
    </>
  )
}

// ----------------------------------------------------------------- 5. LQR
const Matrix = ({ name, rows, colour }) => (
  <div className="matrix" style={{ '--c': colour }}>
    <span>{name} =</span>
    <table aria-label={`Matrix ${name}`}><tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{typeof v === 'number' ? v.toFixed(v === 0 || Number.isInteger(v) ? 0 : 2).replace('-', '−') : v}</td>)}</tr>)}</tbody></table>
  </div>
)
export function LqrFigure() {
  const { A, B, K } = useMemo(() => {
    const d = defaults('lqr')
    return { ...linearise(NOMINAL), K: lqr(NOMINAL, d.qth, d.qx, d.r).g.map((v) => -v) }
  }, [])
  const t = useMemo(() => [run('lqr', { params: { r: 0.1 }, seconds: 6 }), run('lqr', { params: { r: 50 }, seconds: 6 })], [])
  return (
    <>
      <div className="matrices">
        <Matrix name="A" rows={A} colour={C.estimate} />
        <Matrix name="B" rows={B.map((v) => [v])} colour={C.target} />
        <Matrix name="K" rows={[K]} colour={C.motor} />
      </div>
      <p className="fine">Rows and columns are position, speed, lean, lean rate. These are the live numbers for this machine and the default Q and R.</p>
      <Plot
        className="fig" title="Same start, two prices for force: motor force (N)" deps={[t]}
        draw={(c, w, h) => drawChart(c, w, h, {
          x: [0, 3], y: [-20, 60], xlabel: 'seconds', yTicks: 20,
          series: [{ pts: force(t[0]), colour: C.motor, width: 2.4 }, { pts: force(t[1]), colour: C.target, dash: [6, 4] }],
        })}
      />
      <Key items={[[C.motor, 'R = 0.1, force is cheap'], [C.target, 'R = 50, force is dear', 1]]} />
    </>
  )
}

// ----------------------------------------------------------------- 6. Kalman
const SIG = { key: 'sigma', label: 'Sensor σ', min: 0.2, max: 3, step: 0.05, digits: 2, help: 'Make the sensor worse and the answer slides towards the prediction.' }
export function KalmanFigure() {
  const [s2, setS2] = useState(1.1)
  const p = { mean: -0.8, sigma: 0.7 }
  const z = { mean: 0.9, sigma: s2 }
  const f = fuse(p.mean, p.sigma, z.mean, z.sigma)
  const bell = (m, s) => Array.from({ length: 201 }, (_, i) => {
    const x = -4 + i / 25
    return [x, Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI))]
  })
  return (
    <>
      <Plot
        className="fig" title="Two uncertain opinions make one better one" deps={[s2]}
        draw={(c, w, h) => drawChart(c, w, h, {
          x: [-4, 4], y: [0, Math.max(0.8, 0.45 / f.sigma)], yTicks: f.sigma < 0.35 ? 0.5 : 0.2, xlabel: 'where the pole might be',
          series: [
            { pts: bell(p.mean, p.sigma), colour: C.target, dash: [6, 4] },
            { pts: bell(z.mean, z.sigma), colour: C.muted },
            { pts: bell(f.mean, f.sigma), colour: C.estimate, width: 2.6, area: true },
          ],
        })}
      />
      <Key items={[[C.target, 'Prediction, σ 0.70', 1], [C.muted, `Reading, σ ${s2.toFixed(2)}`], [C.estimate, `Fused, σ ${f.sigma.toFixed(2)}`]]} />
      <div className="fig-controls"><Slider id="fig-sigma" spec={SIG} value={s2} onChange={setS2} /></div>
      <p className="readout" role="status">Kalman gain {f.k.toFixed(2)}: the answer moves {Math.round(f.k * 100)}% of the way from the prediction to the reading.</p>
    </>
  )
}

// ----------------------------------------------------------------- 7. Particles
export function ParticleFigure() {
  const stages = useMemo(() => {
    const r = createRng(12)
    const n = 60
    const x0 = Array.from({ length: n }, () => r.uniform())
    const like = (x, m, s) => Math.exp(-0.5 * ((x - m) / s) ** 2)
    const norm = (w) => {
      const s = w.reduce((a, b) => a + b, 0)
      return w.map((v) => v / s)
    }
    const w1 = norm(x0.map((x) => like(x, 0.62, 0.09)))
    const x2 = Array.from(systematic(w1, n, r), (i) => x0[i] + 0.018 * r.normal())
    const w3 = norm(x0.map((x) => like(x, 0.27, 0.05) + like(x, 0.75, 0.05)))
    const x3 = Array.from(systematic(w3, n, r), (i) => x0[i] + 0.012 * r.normal())
    const flat = Array(n).fill(1 / n)
    return [
      ['1. Guess everywhere', x0, flat, null],
      ['2. Weigh by the reading', x0, w1, [[0.62, 0.09]]],
      ['3. Resample', x2, flat, null],
      ['4. Two answers at once', x3, flat, [[0.27, 0.05], [0.75, 0.05]]],
    ]
  }, [])
  const draw = (x, w, bells) => (canvas, W, H) => {
    const c = fit(canvas, W, H)
    if (!c) return
    c.clearRect(0, 0, W, H)
    const B = H - 12
    const max = Math.max(...w)
    if (bells) {
      c.beginPath()
      for (let i = 0; i <= 100; i++) {
        const u = i / 100
        const y = Math.max(...bells.map(([m, s]) => Math.exp(-0.5 * ((u - m) / s) ** 2)))
        c[i ? 'lineTo' : 'moveTo'](6 + u * (W - 12), B - y * (B - 16))
      }
      c.strokeStyle = C.muted
      c.lineWidth = 1.5
      c.setLineDash([5, 4])
      c.stroke()
      c.setLineDash([])
    }
    line(c, 4, B, W - 4, B, C.gridStrong)
    x.forEach((v, i) => {
      const px = 6 + Math.min(1, Math.max(0, v)) * (W - 12)
      const k = w[i] / max
      const top = B - 5 - k * (bells && w[0] !== w[1] ? B - 24 : B * 0.24)
      line(c, px, B, px, top, alpha(C.estimate, 0.15 + 0.5 * k))
      c.fillStyle = alpha(C.estimate, 0.25 + 0.75 * k)
      c.beginPath()
      c.arc(px, top, 1.5 + 2.2 * k, 0, 7)
      c.fill()
    })
  }
  return (
    <div className="fig-grid">
      {stages.map(([title, x, w, bells]) => <Plot key={title} title={title} deps={[]} draw={draw(x, w, bells)} />)}
    </div>
  )
}

// ----------------------------------------------------------------- 8. Bang-bang
export function BangFigure() {
  const t = useMemo(() => [run('bb', { seconds: 2.5 }), run('lqr', { seconds: 2.5 })], [])
  return (
    <>
      <Plot
        className="fig" title="Motor force from the same 11° start (N)" deps={[t]}
        draw={(c, w, h) => drawChart(c, w, h, {
          x: [0, 2], y: [-100, 100], xlabel: 'seconds', yTicks: 50,
          series: [{ pts: force(t[0]), colour: C.motor, step: true, width: 1.6, area: true }, { pts: force(t[1]), colour: C.estimate, width: 2.6 }],
        })}
      />
      <Key items={[[C.motor, 'Bang-bang: all or nothing'], [C.estimate, 'LQR: only what is needed']]} />
    </>
  )
}

// ----------------------------------------------------------------- 9. MPC
export function MpcFigure() {
  const d = useMemo(() => {
    const t = run('mpc', { seconds: 0.45, angle: 0.3 })
    const f = t[t.length - 1]
    const { candidates, best } = f.frame.info
    const from = f.t - 1 / 60
    const at = t[t.length - 2]
    const path = (p) => [[from, at.th], ...p.path.map((s, i) => [from + (i + 1) * MPC_DT, s[2] * DEG])]
    return { past: th(t).slice(0, -1), futures: candidates.slice(0, 60).map(path), best: path(best), now: from }
  }, [])
  return (
    <>
      <Plot
        className="fig" title="Lean: what happened, and every future considered (°)" deps={[d]}
        draw={(c, w, h) => drawChart(c, w, h, {
          x: [0, 1.2], y: [-15, 20], xlabel: 'seconds', yTicks: 10,
          series: [
            ...d.futures.map((pts) => ({ pts, colour: alpha(C.target, 0.28), width: 1 })),
            { pts: d.past, colour: C.text, width: 2.6 }, { pts: d.best, colour: C.estimate, width: 3 },
          ],
          marks: [{ x: d.now, line: true, colour: C.motor, text: 'now', dx: 6 }],
        })}
      />
      <Key items={[[C.text, 'Past'], [C.target, 'Rejected plans'], [C.estimate, 'Best plan']]} />
    </>
  )
}

// ----------------------------------------------------------------- 10. Fuzzy
const LEAN = { key: 'lean', label: 'Lean θ', min: -0.8, max: 0.8, step: 0.01, digits: 2, unit: 'rad' }
const SPIN = { key: 'spin', label: 'Rate θ̇', min: -4, max: 4, step: 0.1, digits: 1, unit: 'rad/s' }
export function FuzzyFigure() {
  const [a, setA] = useState(0.1)
  const [w0, setW] = useState(0.9)
  const p = defaults('fz')
  const r = fuzzyInfer(a, w0, p)
  return (
    <>
      <div className="fig-controls">
        <Slider id="fig-lean" spec={LEAN} value={a} onChange={setA} />
        <Slider id="fig-spin" spec={SPIN} value={w0} onChange={setW} />
      </div>
      <div className="fig-pair">
        <div>
          <Plot title="1. Fuzzify the lean" className="member" deps={[a]} draw={(c, w, h) => drawMembership(c, w, h, { value: a, width: p.tw })} />
          <Plot title="and the rate" className="member" deps={[w0]} draw={(c, w, h) => drawMembership(c, w, h, { value: w0, width: p.dw })} />
        </div>
        <Plot title="2. Fire rules, 3. blend" className="fig tall" deps={[a, w0]} draw={(c, w, h) => drawFuzzy(c, w, h, { info: { th: a, w: w0, fires: r.fires }, F: r.F, params: p })} />
      </div>
      <p className="readout" role="status">{r.fires.length} {r.fires.length === 1 ? 'rule fires' : 'rules fire'}. Force: {r.F.toFixed(0).replace('-', '−')} N.</p>
    </>
  )
}

// ----------------------------------------------------------------- 11. Inversion
export function InversionFigure() {
  const angles = [5, 15, 30, 45, 60]
  const pts = (f) => Array.from({ length: 91 }, (_, i) => [i, f(i / DEG)])
  return (
    <>
      <ol className="chain">
        <li><b>Wish</b><span>θ̈* = −2ζωn·θ̇ − ωn²·θ</span></li>
        <li><b>Invert</b><span>solve the real equations for F</span></li>
        <li><b>Machine</b><span>its sines and cosines cancel</span></li>
        <li><b>Result</b><span>θ̈ = θ̈*, exactly linear</span></li>
      </ol>
      <div className="fig-pair">
        <Plot
          title="Gravity's pull against the straight-line guess" deps={[]}
          draw={(c, w, h) => drawChart(c, w, h, {
            x: [0, 90], y: [0, 1.6], xlabel: 'lean, degrees', yTicks: 0.5,
            series: [{ pts: pts((r) => r), colour: C.target, dash: [6, 4] }, { pts: pts(Math.sin), colour: C.motor, width: 2.6 }],
            marks: [{ x: 58, y: 1.2, text: 'θ (LQR)', colour: C.target, align: 'right' }, { x: 66, y: 0.75, text: 'sin θ (real)', colour: C.motor }],
          })}
        />
        <table className="data">
          <caption>How wrong is sin θ ≈ θ?</caption>
          <thead><tr><th>Lean</th><th>sin θ</th><th>θ, rad</th><th>Error</th></tr></thead>
          <tbody>{angles.map((d) => {
            const r = d / DEG
            return <tr key={d}><td>{d}°</td><td>{Math.sin(r).toFixed(3)}</td><td>{r.toFixed(3)}</td><td>{((r / Math.sin(r) - 1) * 100).toFixed(1)}%</td></tr>
          })}</tbody>
        </table>
      </div>
    </>
  )
}

// ----------------------------------------------------------------- 12. MRAC
export function MracFigure() {
  const [a, b] = useMemo(() => [shovePeaks('mrac'), shovePeaks('mrac', 5, { params: { gamma: 0 } })], [])
  const top = Math.ceil(Math.max(...b) / 5) * 5
  return (
    <>
      <div className="bars" role="img" aria-label={`Largest lean after each shove. Learning: ${a.map((v) => v.toFixed(0)).join(', ')} degrees. Not learning: ${b.map((v) => v.toFixed(0)).join(', ')} degrees.`}>
        {a.map((v, i) => (
          <div key={i}>
            <span><i style={{ height: `${(b[i] / top) * 100}%`, '--c': C.muted }}><em>{b[i].toFixed(0)}°</em></i><i style={{ height: `${(v / top) * 100}%`, '--c': C.motor }}><em>{v.toFixed(0)}°</em></i></span>
            <small>shove {i + 1}</small>
          </div>
        ))}
      </div>
      <Key items={[[C.muted, 'γ = 0, never learns'], [C.motor, 'γ = 15, learns each time']]} />
    </>
  )
}

// ----------------------------------------------------------------- 13. Comparison
const RACERS = ['pid', 'lqr', 'kf', 'pf', 'bb', 'mpc', 'fz', 'di', 'mrac']
export function RaceFigure() {
  const [rows, setRows] = useState([])
  useEffect(() => {
    let t = 0
    let i = 0
    const next = () => {
      const r = race(RACERS[i])
      setRows((all) => [...all.filter((q) => q.mode !== r.mode), r])
      i += 1
      if (i < RACERS.length) t = setTimeout(next, 0)
    }
    t = setTimeout(next, 30)
    return () => clearTimeout(t)
  }, [])
  const bar = (v, max) => <td><i className="bar" style={{ '--w': `${Math.min(100, (v / max) * 100)}%` }} /></td>
  return (
    <div className="scroll-x">
      <table className="data race">
        <caption>The same full shove for every controller at its default setting, simulated just now in your browser</caption>
        <thead><tr><th>Method</th><th colSpan="2">Largest lean</th><th colSpan="2">Cart travel</th><th>Calm after</th><th>Effort (rms)</th></tr></thead>
        <tbody>
          {RACERS.map((id) => {
            const r = rows.find((q) => q.mode === id)
            return (
              <tr key={id}>
                <th scope="row">{MODE[id].short}</th>
                {r ? <><td>{r.peak.toFixed(1)}°</td>{bar(r.peak, 35)}<td>{r.drift.toFixed(2)} m</td>{bar(r.drift, 5)}<td>{r.fell ? 'fell' : r.settle > 5.9 ? 'over 6 s' : `${r.settle.toFixed(1)} s`}</td><td>{r.effort.toFixed(0)} N</td></> : <td colSpan="6">…</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
