import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const simulatorMarkup =
  '<button id="btn-pid">PID Controller</button><div id="panel-pid">Simulator</div>'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const stylesCss = readFileSync(resolve(repoRoot, 'src/styles.css'), 'utf8')
const simulatorHtml = readFileSync(resolve(repoRoot, 'index.html'), 'utf8')

describe('App', () => {
  beforeEach(() => {
    window.show = vi.fn()
    window.AF = 42
  })

  afterEach(() => {
    delete window.show
    delete window.AF
    vi.restoreAllMocks()
  })

  describe('shell layout', () => {
    it('lets the app shell span nearly the full viewport width', () => {
      const shellRules = [...stylesCss.matchAll(/\.app-shell\s*\{([^}]*)\}/gs)].map(
        (match) => match[1],
      )

      expect(shellRules.length).toBeGreaterThanOrEqual(1)
      for (const rule of shellRules) {
        expect(rule).toMatch(/width:\s*calc\(100%\s*-\s*\d+px\)/)
        expect(rule).not.toMatch(/\d{4,}px/)
      }
    })

    it('renders a compact brand header and the simulator workbench', () => {
      render(<App simulatorMarkup={simulatorMarkup} />)

      expect(
        screen.getByRole('heading', {
          name: 'Control System Techniques Visualizer',
        }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('link', {
          name: 'Control System Techniques Visualizer',
        }),
      ).toBeInTheDocument()
      expect(screen.getAllByText('Control System Techniques Visualizer')).toHaveLength(2)
      expect(
        screen.queryByRole('heading', {
          name: /see control theory.*come alive/i,
        }),
      ).not.toBeInTheDocument()
      expect(screen.queryByText('Controller workbench')).not.toBeInTheDocument()
      expect(
        screen.getByText(/keep an unstable inverted pendulum/),
      ).toBeInTheDocument()
      expect(
        screen.getByText(/Built for curious minds, control engineers/),
      ).toBeInTheDocument()
    })

    it('exposes a skip link targeting the simulator', () => {
      render(<App simulatorMarkup="<div />" />)

      expect(screen.getByRole('link', { name: 'Skip to simulator' })).toHaveAttribute(
        'href',
        '#simulator',
      )
    })

    it('indicates the simulation is live without window-chrome chrome', () => {
      render(<App simulatorMarkup="<div />" />)

      expect(screen.getByText('Interactive simulation')).toBeInTheDocument()
      expect(screen.queryByText('Simulation running')).not.toBeInTheDocument()
      expect(screen.queryByText('60 Hz physics engine')).not.toBeInTheDocument()
    })
  })

  describe('simulator workspace', () => {
    it('injects the simulator markup into the workspace', () => {
      render(<App simulatorMarkup={simulatorMarkup} />)

      expect(
        screen.getByRole('button', { name: 'PID Controller' }),
      ).toBeInTheDocument()
      expect(screen.getByText('Simulator')).toBeInTheDocument()
    })

    it('does not render anything when no markup is provided', () => {
      const { container } = render(<App />)

      expect(container.querySelector('.simulator-workspace')).toBeEmptyDOMElement()
    })

    it('draws a compact cart under a taller unbalanced pendulum', () => {
      const wheelFn = simulatorHtml.match(/function wheel\(wx\)\{[^}]+\}/)
      const wheelY = simulatorHtml.match(
        /var wheelR=Math\.max\(\d+,Math\.round\(cartH\*[\d.]+\)\);[\s\S]*?var wheelY=railY-wheelR/,
      )
      const cartW = simulatorHtml.match(
        /var cartW=Math\.max\((\d+),Math\.round\(Math\.min\(W\*([\d.]+),(\d+)\)\)\)/,
      )
      const rodLen = simulatorHtml.match(
        /var rl=Math\.max\((\d+),Math\.round\(Math\.min\(pivotY-\d+,H\*([\d.]+)\)\)\)/,
      )
      const bobR = simulatorHtml.match(
        /var bobR=Math\.max\((\d+),Math\.round\(Math\.min\(H\*([\d.]+),(\d+)\)\)\)/,
      )
      const bodyStops = simulatorHtml.match(
        /body\.addColorStop\(0,'([^']+)'\);body\.addColorStop\(\.55,'([^']+)'\);body\.addColorStop\(1,'([^']+)'\)/,
      )
      const plantAspect = stylesCss.match(
        /\.simulator-workspace\s+\.panel\s*>\s*canvas:first-of-type\s*\{[^}]*?aspect-ratio:\s*([\d.]+)\s*\/\s*([\d.]+)/s,
      )
      const plantMaxHeight = stylesCss.match(
        /\.simulator-workspace\s+\.panel\s*>\s*canvas:first-of-type\s*\{[^}]*?max-height:\s*min\(([^)]+)\)/s,
      )

      expect(wheelFn).not.toBeNull()
      expect(wheelFn[0]).toMatch(/c\.arc\(wx,wheelY,/)
      // Wheel bottoms rest on the rail top (center at railY − radius).
      expect(wheelY).not.toBeNull()
      expect(cartW).not.toBeNull()
      expect(Number(cartW[1])).toBeLessThanOrEqual(90)
      expect(Number(cartW[2])).toBeLessThanOrEqual(0.13)
      expect(Number(cartW[3])).toBeLessThanOrEqual(120)
      expect(rodLen).not.toBeNull()
      expect(Number(rodLen[2])).toBeGreaterThanOrEqual(0.4)
      expect(bobR).not.toBeNull()
      expect(Number(bobR[1])).toBeLessThanOrEqual(12)
      expect(Number(bobR[2])).toBeLessThanOrEqual(0.07)
      expect(Number(bobR[3])).toBeLessThanOrEqual(16)
      expect(plantAspect).not.toBeNull()
      expect(Number(plantAspect[1]) / Number(plantAspect[2])).toBeGreaterThan(2.2)
      expect(plantMaxHeight).not.toBeNull()
      expect(plantMaxHeight[1]).toMatch(/240px/)
      expect(bodyStops).not.toBeNull()
      expect(bodyStops.slice(1)).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^#[0-9a-f]{6}$/i),
        ]),
      )
      // Cart body uses blue tones (stronger blue channel than red).
      for (const stop of bodyStops.slice(1)) {
        const r = Number.parseInt(stop.slice(1, 3), 16)
        const b = Number.parseInt(stop.slice(5, 7), 16)
        expect(b).toBeGreaterThan(r + 40)
      }
    })

    it('scrolls background texture with cart position for a velocity frame of reference', () => {
      const dPend = simulatorHtml.match(/function dPend\([\s\S]*?return c;\}/)
      expect(dPend).not.toBeNull()
      expect(dPend[0]).toMatch(/pxPerM/)
      expect(dPend[0]).toMatch(/scroll=\(\(-s\.x\*pxPerM\)%maj\+maj\)%maj/)
      expect(dPend[0]).toMatch(/c\.lineTo\(sx,railY\)/)
      expect(dPend[0]).toMatch(/gScroll=\(\(-s\.x\*pxPerM\)%min\+min\)%min/)
    })

    it('keeps Kalman filter lesson Gaussians within the canvas', () => {
      const lesson = simulatorHtml.match(
        /\{t:'LQR \(Kalman Filters\)',draw:function\(\)\{[\s\S]*?\},h:/,
      )
      expect(lesson).not.toBeNull()
      expect(lesson[0]).not.toMatch(/y\*sig\*80\*150/)

      const scaleMatch = lesson[0].match(/py=H-30-y\*(\d+(?:\.\d+)?)/)
      expect(scaleMatch).not.toBeNull()
      const scale = Number(scaleMatch[1])
      const canvasHeight = 200
      const baseline = canvasHeight - 30
      const peaks = [0.7, 1.1, 0.55].map(
        (sig) => 1 / (sig * Math.sqrt(2 * Math.PI)),
      )

      for (const peak of peaks) {
        const py = baseline - peak * scale
        expect(py).toBeGreaterThanOrEqual(8)
        expect(py).toBeLessThan(baseline)
      }
    })
  })

  describe('simulation lifecycle', () => {
    it('starts the LQR simulation after mounting', () => {
      render(<App simulatorMarkup="<div />" />)

      expect(window.show).toHaveBeenCalledOnce()
      expect(window.show).toHaveBeenCalledWith('lqr')
    })

    it('cancels the animation frame when unmounted', () => {
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

      const { unmount } = render(<App simulatorMarkup="<div />" />)

      unmount()

      expect(window.cancelAnimationFrame).toHaveBeenCalledOnce()
      expect(window.cancelAnimationFrame).toHaveBeenCalledWith(42)
    })

    it('throws when the simulator engine failed to initialize', () => {
      delete window.show

      expect(() => render(<App simulatorMarkup="<div />" />)).toThrow(
        'The simulator engine failed to initialize.',
      )
    })
  })
})
