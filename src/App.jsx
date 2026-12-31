import { useEffect, useMemo, useRef, useState } from 'react'
import { HOW } from './content/how.jsx'
import { MODE, MODES } from './sim/modes.js'
import { Analysis, Signature } from './ui/Analysis.jsx'
import { Engine } from './ui/engine.js'
import { Help } from './ui/Help.jsx'
import { useEngine, useMedia } from './ui/hooks.js'
import { Icon } from './ui/icons.jsx'
import { Lessons } from './ui/Lessons.jsx'
import { Scopes } from './ui/Scopes.jsx'
import { Stage } from './ui/Stage.jsx'
import { Buttons, Push, Scrubber } from './ui/Transport.jsx'
import { Tune, useAutotune } from './ui/Tune.jsx'

const fromHash = () => {
  const id = window.location.hash.slice(1)
  return MODE[id] ? id : 'lqr'
}
const embedded = () => {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

function ModeTabs({ mode, onPick }) {
  const row = useRef(null)
  useEffect(() => {
    const el = row.current?.querySelector('[aria-selected=true]')
    if (el && row.current.scrollTo) row.current.scrollTo({ left: el.offsetLeft - (row.current.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' })
  }, [mode])
  const keys = (e) => {
    const at = MODES.findIndex((m) => m.id === mode)
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: MODES.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    e.stopPropagation()
    const m = MODES[(to + MODES.length) % MODES.length]
    onPick(m.id)
    row.current.querySelector(`#btn-${m.id}`).focus()
  }
  return (
    <nav className="modes" role="tablist" aria-label="Controller" ref={row} onKeyDown={keys}>
      {MODES.map((m) => (
        <button
          key={m.id} id={`btn-${m.id}`} type="button" role="tab" aria-selected={m.id === mode} aria-controls={`panel-${m.id}`}
          tabIndex={m.id === mode ? 0 : -1} className={`${m.id === mode ? 'active' : ''} mode-${m.id}`} title={m.name} onClick={() => onPick(m.id)}
        >
          {m.short}
        </button>
      ))}
    </nav>
  )
}

export default function App({ engine: given }) {
  const engine = useMemo(() => given || new Engine(fromHash()), [given])
  useEngine(engine)
  const { mode } = engine
  const [tab, setTab] = useState('tune')
  const [help, setHelp] = useState(false)
  const compact = useMedia('(max-width: 899px), (max-height: 500px)')
  const roomy = useMedia('(min-width: 1240px) and (min-height: 760px)')
  const tuner = useAutotune(engine)
  const live = mode !== 'learn'

  useEffect(() => {
    engine.start()
    return () => engine.stop()
  }, [engine])

  const pick = (id) => {
    tuner.cancel()
    engine.setMode(id)
    try {
      window.history.replaceState(null, '', `#${id}`)
    } catch {
      // Some sandboxed frames refuse. The link just will not update.
    }
  }
  useEffect(() => {
    const f = () => pick(fromHash())
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  useEffect(() => {
    if (compact) setTab((t) => (t === 'tune' ? 'scopes' : t))
    else setTab((t) => (t === 'scopes' ? 'tune' : t))
  }, [compact])

  const act = useRef(null)
  act.current = { pick, live, tune: tuner.start, setTab, setHelp, help }
  useEffect(() => {
    const held = new Set()
    const release = () => {
      if (held.size) {
        held.clear()
        engine.push(0)
      }
    }
    const typing = (el) => el?.closest?.('input, select, textarea, [contenteditable], dialog, [role=tablist]')
    const down = (e) => {
      const a = act.current
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '?') return a.setHelp(true)
      if (a.help || typing(e.target)) return
      if (/^[0-9]$/.test(e.key)) return a.pick(MODES[e.key === '0' ? 9 : Number(e.key) - 1].id)
      if (e.key === 'l' || e.key === 'L') return a.pick('learn')
      if (!a.live) return
      const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (dir) {
        e.preventDefault()
        if (!e.repeat) {
          held.add(e.key)
          engine.push(dir)
        }
      } else if (e.key === ' ') {
        if (e.target.closest?.('button, a')) return
        e.preventDefault()
        engine.toggle()
      } else if (e.key === ',') engine.step(-1)
      else if (e.key === '.') engine.step(1)
      else if (e.key === 'r' || e.key === 'R') engine.reset()
      else if ((e.key === 't' || e.key === 'T') && MODE[engine.sim.mode].params.length) {
        a.setTab('tune')
        a.tune()
      }
    }
    const up = (e) => {
      if (held.delete(e.key)) engine.push(held.has('ArrowLeft') ? -1 : held.has('ArrowRight') ? 1 : 0)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
    }
  }, [engine])

  const tabs = [...(compact ? [['scopes', 'Scopes']] : []), ['tune', 'Tune'], ['analysis', 'Analysis'], ['how', compact ? 'How' : 'How it works']]
  const cols = compact ? 9 : MODE_COLS(mode)
  return (
    <div className={`app-shell ${live ? '' : 'reading'} ${embedded() ? 'embedded' : ''}`}>
      <header className="top">
        <svg className="mark" viewBox="0 0 32 32" aria-hidden="true"><path d="M5 26h22" /><path d="M10 21h12v3H10z" className="fill" /><path d="M16 21 21 9" /><circle cx="21.500" cy="7.500" r="3.500" className="bob" /></svg>
        <h1><span>Control System Techniques</span> Visualizer</h1>
        <button type="button" className="icon help-open" aria-label="Help and shortcuts" title="Help and shortcuts  ?" onClick={() => setHelp(true)}><Icon name="help" /></button>
      </header>
      <ModeTabs mode={mode} onPick={pick} />
      {live ? (
        <main className={`lab mode-${mode}`} id={`panel-${mode}`} role="tabpanel" aria-labelledby={`btn-${mode}`}>
          <Stage key={mode === 'manual' ? 'manual' : 'auto'} engine={engine} mode={mode} />
          <div className="transport" onMouseDown={(e) => { if (e.target.closest('button')) e.preventDefault() }}>
            <Push engine={engine} dir={-1} manual={mode === 'manual'} />
            <Buttons engine={engine} />
            {!compact && <Scrubber engine={engine} />}
            <Push engine={engine} dir={1} manual={mode === 'manual'} />
          </div>
          {!compact && (
            <div className={`bench ${roomy ? 'roomy' : ''}`}>
              <Scopes engine={engine} mode={mode} columns={cols} />
              {roomy && <Signature engine={engine} mode={mode} note={false} />}
            </div>
          )}
          <aside className="inspector">
            <div className="tabs" role="tablist" aria-label="Details" onKeyDown={(e) => {
              const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
              if (!d) return
              e.preventDefault()
              const i = tabs.findIndex(([id]) => id === tab)
              const id = tabs[(i + d + tabs.length) % tabs.length][0]
              setTab(id)
              document.getElementById(`tab-${id}`)?.focus()
            }}>
              {tabs.map(([id, label]) => <button key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="details" tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>{label}</button>)}
            </div>
            <div className="details" id="details" role="tabpanel" aria-labelledby={`tab-${tab}`} key={`${tab}-${mode}`} tabIndex={-1}>
              {tab === 'scopes' && compact && <><Scrubber engine={engine} /><Scopes engine={engine} mode={mode} columns={cols} /></>}
              {tab === 'tune' && <Tune engine={engine} mode={mode} tuner={tuner} />}
              {tab === 'analysis' && <Analysis engine={engine} mode={mode} signature={!roomy} />}
              {tab === 'how' && <div className="pane how"><h3 className="how-title">How {mode === 'manual' ? 'to survive' : `${MODE[mode].short} works`}</h3>{HOW[mode]}</div>}
            </div>
          </aside>
        </main>
      ) : <Lessons onTry={pick} />}
      {help && <Help onClose={() => setHelp(false)} />}
    </div>
  )
}
/** Strips on the bottom row, which carry the time labels. */
const MODE_COLS = (mode) => ({ pf: 3, mrac: 3, manual: 3 })[mode] || 2
