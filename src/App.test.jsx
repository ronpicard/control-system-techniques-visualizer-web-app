import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

describe('App', () => {
  beforeEach(() => {
    window.show = vi.fn()
    window.AF = 1
  })

  afterEach(() => {
    delete window.show
    delete window.AF
  })

  it('renders the modern shell around the simulator controls', () => {
    render(
      <App
        simulatorMarkup={
          '<button id="btn-pid">PID Controller</button><div id="panel-pid">Simulator</div>'
        }
      />,
    )

    expect(
      screen.getByRole('heading', {
        name: /see control theory.*come alive/i,
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'PID Controller' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Controller workbench')).toBeInTheDocument()
  })

  it('starts the PID simulation after mounting', () => {
    render(<App simulatorMarkup="<div />" />)

    expect(window.show).toHaveBeenCalledOnce()
    expect(window.show).toHaveBeenCalledWith('pid')
  })
})
