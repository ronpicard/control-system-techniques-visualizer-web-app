import { useLayoutEffect } from 'react'

const repositoryUrl =
  'https://github.com/ronpicard/control-system-techniques-visualizer-web-app'

function BrandMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40">
      <path d="M7 28V12l13-7 13 7v16l-13 7-13-7Z" />
      <path d="M12 23c3.5 0 3.5-8 7-8s3.5 10 8 10" />
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <path d="M4 10h12M11 5l5 5-5 5" />
    </svg>
  )
}

function App({ simulatorMarkup }) {
  useLayoutEffect(() => {
    if (typeof window.show !== 'function') {
      throw new Error('The simulator engine failed to initialize.')
    }

    window.show('lqr')

    return () => {
      window.cancelAnimationFrame(window.AF)
    }
  }, [])

  return (
    <div className="app-shell">
      <a className="skip-link" href="#simulator">
        Skip to simulator
      </a>

      <header className="site-header">
        <a className="brand" href="./" aria-label="Control System Techniques Visualizer">
          <BrandMark />
          <span className="brand-copy">
            <h1>Control System Techniques Visualizer</h1>
            <p>
              Learn how various control methods keep an unstable inverted pendulum
              system balanced.
            </p>
          </span>
        </a>
        <div className="header-actions">
          <span className="live-badge">
            <i />
            Interactive simulation
          </span>
          <a href={repositoryUrl} target="_blank" rel="noreferrer">
            View source
            <ArrowIcon />
          </a>
        </div>
      </header>

      <main>
        <section className="lab-section" id="simulator">
          <div className="simulator-frame">
            <div
              className="simulator-workspace"
              dangerouslySetInnerHTML={{ __html: simulatorMarkup }}
            />
          </div>
        </section>
      </main>

      <footer>
        <div className="brand footer-brand">
          <BrandMark />
          <span>Control System Techniques Visualizer</span>
        </div>
        <p>Built for curious minds, control engineers, and lifelong learners.</p>
      </footer>
    </div>
  )
}

export default App
