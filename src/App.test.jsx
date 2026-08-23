import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const simulatorMarkup =
  '<button id="btn-pid">PID Controller</button><div id="panel-pid">Simulator</div>'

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

    it('indicates the simulation is live', () => {
      render(<App simulatorMarkup="<div />" />)

      expect(screen.getByText('Interactive simulation')).toBeInTheDocument()
      expect(screen.getByText('Simulation running')).toBeInTheDocument()
      expect(screen.getByText('60 Hz physics engine')).toBeInTheDocument()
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
  })

  describe('simulation lifecycle', () => {
    it('starts the PID simulation after mounting', () => {
      render(<App simulatorMarkup="<div />" />)

      expect(window.show).toHaveBeenCalledOnce()
      expect(window.show).toHaveBeenCalledWith('pid')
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
