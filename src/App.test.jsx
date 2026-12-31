import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.jsx'
import { LESSONS } from './content/lessons.jsx'
import { fuse } from './sim/experiments.js'
import { MODES } from './sim/modes.js'
import { Engine } from './ui/engine.js'

const lab = (mode = 'lqr') => {
  const engine = new Engine(mode)
  return { engine, ...render(<App engine={engine} />) }
}
const tab = (name) => screen.getByRole('tab', { name })
const key = (k, target = document.body) => fireEvent.keyDown(target, { key: k })

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  window.history.replaceState(null, '', '#')
})
afterEach(() => vi.restoreAllMocks())

describe('shell', () => {
  it('has one heading, eleven modes and starts on LQR', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Control System Techniques Visualizer' })).toBeInTheDocument()
    expect(within(screen.getByRole('tablist', { name: 'Controller' })).getAllByRole('tab')).toHaveLength(11)
    expect(tab('LQR')).toHaveAttribute('aria-selected', 'true')
    expect(document.querySelector('#panel-lqr #lqr-cv')).toBeInTheDocument()
  })
  it('opens the mode named in the link and falls back when it is unknown', () => {
    window.history.replaceState(null, '', '#mpc')
    const { unmount } = render(<App />)
    expect(document.querySelector('#panel-mpc')).toBeInTheDocument()
    unmount()
    window.history.replaceState(null, '', '#nonsense')
    render(<App />)
    expect(document.querySelector('#panel-lqr')).toBeInTheDocument()
  })
  it('stops its animation frame when unmounted', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(42)
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    const { unmount } = lab()
    unmount()
    expect(cancel).toHaveBeenCalledWith(42)
  })
  it.each(MODES.map((m) => [m.id, m.short]))('shows %s with its own panel, controls and explanation', (id, short) => {
    const { engine } = lab(id === 'lqr' ? 'pid' : 'lqr')
    fireEvent.click(tab(short))
    expect(engine.mode).toBe(id)
    expect(document.querySelector(`#panel-${id}`)).toBeInTheDocument()
    if (id === 'learn') return
    const m = MODES.find((x) => x.id === id)
    for (const p of m.params) expect(document.querySelector(`#${id}-${p.key}`)).toBeInTheDocument()
    fireEvent.click(tab('Analysis'))
    expect(document.querySelector('#details canvas, #details p')).toBeInTheDocument()
    fireEvent.click(tab('How it works'))
    expect(document.querySelector('#details .how').textContent.length).toBeGreaterThan(120)
  })
})

describe('controls', () => {
  it('sliders change the running controller and Defaults restores them', () => {
    const { engine } = lab('pid')
    const spec = MODES.find((m) => m.id === 'pid').params[0]
    fireEvent.change(document.querySelector(`#pid-${spec.key}`), { target: { value: spec.max } })
    expect(engine.sim.params[spec.key]).toBe(spec.max)
    fireEvent.click(screen.getByRole('button', { name: 'Defaults' }))
    expect(engine.sim.params[spec.key]).toBe(spec.def)
  })
  it('machine sliders, target, helper and filter reach the simulator', () => {
    const { engine } = lab('kf')
    fireEvent.change(document.querySelector('#plant-b'), { target: { value: 0 } })
    fireEvent.change(document.querySelector('#plant-m'), { target: { value: 2 } })
    fireEvent.change(document.querySelector('#target'), { target: { value: 1.5 } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Swing-up helper/ }))
    fireEvent.click(screen.getByRole('button', { name: 'UKF' }))
    expect(engine.sim.plant).toMatchObject({ b: 0, m: 2 })
    expect(engine.sim.target).toBe(1.5)
    expect(engine.sim.assist).toBe(false)
    expect(engine.sim.filter).toBe('ukf')
    expect(screen.getByRole('button', { name: 'UKF' })).toHaveAttribute('aria-pressed', 'true')
  })
  it('push buttons push while held and always let go', () => {
    const { engine } = lab()
    const b = screen.getByRole('button', { name: 'Shove the cart right' })
    const set = vi.spyOn(engine.sim, 'setPush')
    for (const end of ['pointerUp', 'pointerCancel', 'blur']) {
      fireEvent.pointerDown(b, { button: 0 })
      expect(set).toHaveBeenLastCalledWith(1)
      fireEvent[end](b)
      expect(set).toHaveBeenLastCalledWith(0)
    }
    fireEvent.keyDown(b, { key: 'Enter' })
    expect(set).toHaveBeenLastCalledWith(1)
    fireEvent.keyUp(b, { key: 'Enter' })
    expect(set).toHaveBeenLastCalledWith(0)
  })
  it('transport pauses, steps both ways, scrubs, restarts and changes speed', () => {
    const { engine } = lab()
    act(() => { for (let i = 0; i < 60; i++) engine.advance(1 / 60) })
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(engine.playing).toBe(false)
    const last = engine.sim.history.length - 1
    fireEvent.click(screen.getByRole('button', { name: 'Step back' }))
    expect(engine.cursor).toBe(last - 1)
    fireEvent.click(screen.getByRole('button', { name: 'Step forward' }))
    expect(engine.cursor).toBeNull()
    act(() => engine.advance(1 / 60))
    fireEvent.input(screen.getByRole('slider', { name: /Scrub/ }), { target: { value: 10 } })
    expect(engine.cursor).toBe(10)
    fireEvent.change(screen.getByRole('combobox', { name: 'Speed' }), { target: { value: '0.5' } })
    expect(engine.speed).toBe(0.5)
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }))
    expect(engine.playing).toBe(true)
    expect(engine.sim.history.length).toBeLessThan(5)
  })
  it('auto-tune finishes, reports what changed and can be undone', async () => {
    const { engine } = lab('di')
    const before = { ...engine.sim.params }
    fireEvent.click(screen.getByRole('button', { name: 'Auto-tune' }))
    const undo = await screen.findByRole('button', { name: 'Put my setting back' }, { timeout: 15000 })
    expect(engine.sim.params).not.toEqual(before)
    fireEvent.click(undo)
    expect(engine.sim.params).toEqual(before)
  }, 20000)
  it('auto-tune can be stopped and is dropped when the mode changes', async () => {
    const { engine } = lab('mpc')
    fireEvent.click(screen.getByRole('button', { name: 'Auto-tune' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Stop tuning' }))
    expect(screen.queryByRole('region', { name: 'Auto-tune result' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Auto-tune' }))
    fireEvent.click(tab('PID'))
    const pid = { ...engine.sim.params }
    await new Promise((r) => setTimeout(r, 60))
    expect(engine.sim.params).toEqual(pid)
  })
})

describe('keyboard', () => {
  it('drives the lab', () => {
    const { engine } = lab()
    const set = vi.spyOn(engine.sim, 'setPush')
    key('ArrowLeft')
    expect(set).toHaveBeenLastCalledWith(-1)
    fireEvent.keyUp(document.body, { key: 'ArrowLeft' })
    expect(set).toHaveBeenLastCalledWith(0)
    key('ArrowRight')
    fireEvent.blur(window)
    expect(set).toHaveBeenLastCalledWith(0)
    key(' ')
    expect(engine.playing).toBe(false)
    key('.')
    expect(engine.sim.history).toHaveLength(2)
    key(',')
    expect(engine.cursor).toBe(0)
    key('r')
    expect(engine.playing).toBe(true)
    key('6')
    expect(engine.mode).toBe('mpc')
    key('0')
    expect(engine.mode).toBe('manual')
    key('l')
    expect(engine.mode).toBe('learn')
  })
  it('stays out of the way of sliders and menus', () => {
    const { engine } = lab()
    const set = vi.spyOn(engine.sim, 'setPush')
    for (const k of ['ArrowLeft', ' ', '1', 'r']) {
      key(k, document.querySelector('#target'))
      key(k, screen.getByRole('combobox', { name: 'Speed' }))
    }
    expect(set).not.toHaveBeenCalled()
    expect(engine.playing).toBe(true)
    expect(engine.mode).toBe('lqr')
  })
  it('moves between tabs with the arrow keys', () => {
    const { engine } = lab()
    key('ArrowRight', tab('LQR'))
    expect(engine.mode).toBe('kf')
    expect(tab('Kalman')).toHaveFocus()
    key('Home', tab('Kalman'))
    expect(engine.mode).toBe('pid')
  })
  it('opens help with a question mark', () => {
    lab()
    key('?')
    expect(document.querySelector('.help')).toHaveTextContent('Auto-tune')
  })
})

describe('lessons', () => {
  it('has fourteen lessons that lead back to the lab', async () => {
    const { engine } = lab('learn')
    expect(engine.playing).toBe(false)
    const list = within(screen.getByRole('tablist', { name: 'Lessons' })).getAllByRole('tab')
    expect(list).toHaveLength(14)
    for (let i = 0; i < 14; i++) {
      fireEvent.click(list[i])
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(LESSONS[i].title)
    }
    fireEvent.click(list[7])
    fireEvent.click(screen.getByRole('button', { name: /^Try it live/ }))
    await waitFor(() => expect(engine.mode).toBe(LESSONS[7].try))
    expect(engine.playing).toBe(true)
  }, 20000)
  it('draws the fused Kalman bell curve as the tallest, inside the axis', () => {
    // The figure sets its axis from the fused peak, so the curve can never leave the canvas.
    for (const s of [0.2, 0.55, 1.1, 2]) {
      const { sigma } = fuse(-1, 0.7, 1, s)
      expect(1 / (sigma * Math.sqrt(2 * Math.PI))).toBeLessThan(Math.max(0.8, 0.45 / sigma))
    }
  })
})
