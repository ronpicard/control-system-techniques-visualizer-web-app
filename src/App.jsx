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

    window.show('pid')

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
        <a className="brand" href="./" aria-label="Control Lab home">
          <BrandMark />
          <span>
            <strong>CONTROL</strong>
            <em>LAB</em>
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
        <section className="hero" aria-labelledby="page-title">
          <div className="hero-copy">
            <p className="eyebrow">Inverted pendulum playground</p>
            <h1 id="page-title">
              See control theory
              <span> come alive.</span>
            </h1>
            <p className="hero-description">
              Tune, disturb, and compare eleven control strategies in real
              time—then inspect the math behind every response.
            </p>
            <div className="hero-tags" aria-label="Application features">
              <span>11 techniques</span>
              <span>Live physics</span>
              <span>Interactive lessons</span>
            </div>
          </div>

          <div className="system-orbit" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="pendulum">
              <i className="pendulum-rod" />
              <i className="pendulum-mass" />
              <i className="pendulum-cart" />
            </div>
            <span className="orbit-label label-stable">stable</span>
            <span className="orbit-label label-feedback">feedback</span>
          </div>
        </section>

        <section className="lab-section" id="simulator">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Experiment 01</p>
              <h2>Controller workbench</h2>
            </div>
            <p>
              Select a technique, adjust its parameters, and push the cart to
              test its response.
            </p>
          </div>

          <div className="simulator-frame">
            <div className="frame-toolbar" aria-hidden="true">
              <span>
                <i />
                Simulation running
              </span>
              <small>60 Hz physics engine</small>
            </div>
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
          <span>
            <strong>CONTROL</strong>
            <em>LAB</em>
          </span>
        </div>
        <p>Built for curious minds, control engineers, and lifelong learners.</p>
      </footer>
    </div>
  )
}

export default App
