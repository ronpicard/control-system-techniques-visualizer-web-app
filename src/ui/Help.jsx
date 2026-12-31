import { useEffect, useRef } from 'react'
import { C } from '../render/theme.js'
import { Icon } from './icons.jsx'

const KEYS = [
  ['← →', 'Push the cart (hold for more)'], ['Space', 'Play or pause'], [', .', 'Step back or forward one tick'],
  ['R', 'Restart'], ['T', 'Auto-tune'], ['1 to 9', 'Choose a controller'], ['0', 'Manual'], ['L', 'Lessons'], ['?', 'This help'],
]
export function Help({ onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (d.showModal) d.showModal()
    else d.setAttribute('open', '')
  }, [])
  return (
    <dialog ref={ref} className="help" aria-labelledby="help-title" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div>
        <header><h2 id="help-title">How to use the lab</h2><button type="button" className="icon" aria-label="Close help" onClick={onClose}><Icon name="close" /></button></header>
        <p>An upside-down pendulum falls over by itself. The motor in the cart is its only defence. Choose who drives the motor, then try to knock it over.</p>
        <ul className="legend-list">
          <li style={{ '--c': C.motor }}><i />Motor force</li>
          <li style={{ '--c': C.shove }}><i />Your shove, errors, instability</li>
          <li style={{ '--c': C.estimate }}><i />What a filter or plan believes</li>
          <li style={{ '--c': C.target }}><i />Target or reference</li>
        </ul>
        <p><b>Drag</b> the brass bob to pull and flick it. <b>Drag</b> the blue marker to send the cart somewhere.</p>
        <dl className="keys">{KEYS.map(([k, v]) => <div key={k}><dt>{k.split(' ').map((x) => (x === 'to' ? ' to ' : <kbd key={x}>{x}</kbd>))}</dt><dd>{v}</dd></div>)}</dl>
      </div>
    </dialog>
  )
}
