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
    it('lets the app shell use most of a wide desktop viewport', () => {
      const widthCaps = [...stylesCss.matchAll(/\.app-shell\s*\{[^}]*?width:\s*min\([^,]+,\s*(\d+)px\)/gs)].map(
        (match) => Number(match[1]),
      )

      expect(widthCaps.length).toBeGreaterThanOrEqual(1)
      expect(Math.min(...widthCaps)).toBeGreaterThanOrEqual(1500)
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

    it('links to the repository source with a new tab', () => {
      render(<App simulatorMarkup="<div />" />)

      const sourceLink = screen.getByRole('link', { name: /view source/i })
      expect(sourceLink).toHaveAttribute(
        'href',
        'https://github.com/ronpicard/control-system-techniques-visualizer-web-app',
      )
      expect(sourceLink).toHaveAttribute('target', '_blank')
      expect(sourceLink).toHaveAttribute('rel', 'noreferrer')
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

    it('draws a blue cart body with circular wheels and a shorter pendulum', () => {
      const wheelFn = simulatorHtml.match(/function wheel\(wx\)\{[^}]+\}/)
      const wheelY = simulatorHtml.match(
        /var wheelR=Math\.max\(\d+,Math\.round\(cartH\*[\d.]+\)\);[\s\S]*?var wheelY=railY-wheelR/,
      )
      const rodLen = simulatorHtml.match(
        /var rl=Math\.max\((\d+),Math\.round\(Math\.min\(pivotY-\d+,H\*([\d.]+)\)\)\)/,
      )
      const bodyStops = simulatorHtml.match(
        /body\.addColorStop\(0,'([^']+)'\);body\.addColorStop\(\.55,'([^']+)'\);body\.addColorStop\(1,'([^']+)'\)/,
      )

      expect(wheelFn).not.toBeNull()
      expect(wheelFn[0]).toMatch(/c\.arc\(wx,wheelY,/)
      // Wheel bottoms rest on the rail top (center at railY − radius).
      expect(wheelY).not.toBeNull()
      expect(rodLen).not.toBeNull()
      expect(Number(rodLen[1])).toBeLessThanOrEqual(110)
      expect(Number(rodLen[2])).toBeLessThanOrEqual(0.38)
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
