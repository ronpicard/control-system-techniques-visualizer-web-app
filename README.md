# Control System Techniques Visualizer

An interactive lab for control theory. A pendulum stands upside down on a
motorised cart and falls over by itself. Pick a controller, shove the machine,
and watch how each technique saves it.

## Features

- Nine controllers: PID, LQR, LQR with a Kalman filter (extended or
  unscented), LQR with a particle filter, bang-bang (sliding surface), MPC,
  fuzzy logic, dynamic inversion and MRAC
- A manual mode where you are the controller, with a saved best time
- Fourteen illustrated lessons, each with a link into the live lab
- Nonlinear cart-pole physics (RK4 at 240 Hz), independent of the frame rate
- The filter's estimate, the particle cloud, MPC's rejected futures and MRAC's
  reference model drawn on the machine
- Scopes on one time axis, plus phase portrait, poles, Bode plot and margins
- Auto-tune that simulates a grid of settings and shows every trial
- Pause, step in both directions, scrub through the last 15 seconds, and slow
  motion

## Controls

Drag the brass bob to pull or flick the pendulum. Drag the blue marker under
the rail to send the cart somewhere. Hold a Push button for a longer shove.

| Key | Action |
| --- | --- |
| Left, Right | Push the cart |
| Space | Play or pause |
| `,` and `.` | Step back or forward one tick |
| R | Restart |
| T | Auto-tune |
| 1 to 9 | Choose a controller |
| 0 | Manual mode |
| L | Lessons |
| ? | Help |

## Run

Requires Node.js 22.12 or later.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Add a mode to the address to open it
directly, for example `#mpc`.

## Test

```bash
npm test            # physics, controllers, filters, rendering and UI
npm run test:e2e    # desktop and touch layouts in Google Chrome
```

## Deploy

`npm run deploy` builds `dist/` and publishes it to the `gh-pages` branch. The
base path in `vite.config.js` matches this repository's GitHub Pages URL.

## Code layout

- `src/sim` holds physics, controllers, filters, analysis and auto-tune. It has
  no dependency on the browser.
- `src/render` draws the stage, scopes and plots on canvas.
- `src/ui` holds the clock and the React components.
- `src/content` holds the lessons and explanations.

## License

See [LICENSE](LICENSE).
