# Control System Techniques Visualizer

An interactive React laboratory for exploring how control strategies stabilize
an inverted pendulum. Tune each controller, disturb the system, inspect its
response, and work through the included control-theory lessons.

## Features

- Eleven interactive modes: PID, LQR, Kalman and particle filters, bang-bang,
  MPC, fuzzy logic, dynamic inversion, MRAC, manual control, and lessons
- Real-time pendulum physics, state graphs, pole plots, and Bode analysis
- Adjustable controller and environment parameters
- Responsive interface with keyboard and touch controls
- Automated unit and browser smoke tests

## Quickstart

Requires a current Node.js LTS release.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

## Scripts

- `npm run dev` starts the development server.
- `npm test` runs the React unit tests.
- `npm run test:e2e` exercises every simulator mode in Chrome.
- `npm run build` creates the production bundle in `dist/`.
- `npm run preview` previews the production bundle.
- `npm run deploy` publishes `dist/` to the `gh-pages` branch.

## Deployment

The Vite base path is configured for this repository's GitHub Pages URL.
Deployments are published with:

```bash
npm run deploy
```

## License

Licensed under the terms in [LICENSE](LICENSE).
