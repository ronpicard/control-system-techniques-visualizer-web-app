/** Slider specs: key, label, range, step, default, decimals and a one-line meaning. */
const P = (key, label, min, max, step, def, digits, help, unit = '') => ({ key, label, min, max, step, def, digits, help, unit })
/** Spread over decades, so the slider feels even from 0.1 to 100. */
const log = (p) => ({ ...p, log: true })

const pull = (def, help = 'How hard the outer loop steers the cart to the target. 0 lets it drift.') =>
  P('pull', 'Cart pull', 0, 1.5, 0.05, def, 2, help, 'rad/s')
const fmax = (def, max = 300) => P('fmax', 'F max', 20, max, 5, def, 0, 'Strongest force the motor can make.', 'N')
const lqrWeights = [
  P('qth', 'Qθ', 1, 300, 1, 100, 0, 'Penalty on lean. Higher snaps upright faster.'),
  log(P('r', 'R', 0.1, 100, 0.1, 0.5, 1, 'Penalty on force. Higher is gentler and thriftier.')),
]
const filterWeights = [lqrWeights[0], { ...lqrWeights[1], def: 2 }]
const sensor = P('sn', 'Sensor σ', 0.01, 0.3, 0.01, 0.04, 2, 'Noise on the angle reading. This is the world, not the filter.', 'rad')
const process = P('pn', 'Process σ', 0.005, 0.3, 0.005, 0.08, 3, 'How much the filter distrusts its own model.', 'rad/s')

export const MODES = [
  {
    id: 'pid', short: 'PID', name: 'PID', tag: 'Three terms, one error signal',
    params: [
      P('kp', 'Kp', 0, 200, 1, 120, 0, 'Push in proportion to the lean.', 'N/rad'),
      P('ki', 'Ki', 0, 80, 1, 30, 0, 'Push against lean that will not go away.', 'N/rad·s'),
      P('kd', 'Kd', 0, 60, 1, 24, 0, 'Resist fast swinging.', 'N·s/rad'),
      pull(0.6, 'Outer loop that asks for a small lean to bring the cart home. 0 is textbook PID, and the cart drifts.'),
    ],
    fixed: { fmax: 120 },
  },
  {
    id: 'lqr', short: 'LQR', name: 'LQR', tag: 'The optimal state feedback',
    params: [lqrWeights[0], P('qx', 'Qx', 0, 50, 0.5, 20, 1, 'Penalty on distance from the target.'), lqrWeights[1], fmax(150)],
  },
  {
    id: 'kf', short: 'Kalman', name: 'LQR + Kalman filter', tag: 'Optimal control on an estimated state',
    params: [sensor, process, ...filterWeights],
    fixed: { qx: 15, fmax: 150 },
  },
  {
    id: 'pf', short: 'Particle', name: 'LQR + particle filter', tag: 'A swarm of guesses, weighed by evidence',
    params: [P('np', 'Particles', 50, 500, 10, 300, 0, 'More guesses, smoother estimate, more work.'), sensor, process, ...filterWeights],
    fixed: { qx: 15, fmax: 150 },
  },
  {
    id: 'bb', short: 'Bang-bang', name: 'Bang-bang (sliding mode)', tag: 'Full force one way or the other',
    params: [
      P('fmax', 'F max', 10, 200, 5, 80, 0, 'The only force it knows, plus or minus.', 'N'),
      P('lambda', 'λ', 1, 15, 0.5, 4, 1, 'Slope of the sliding line: how fast lean decays on it.', '1/s'),
      P('db', 'Deadband', 0, 0.5, 0.01, 0.06, 2, 'Quiet zone around s = 0 where the motor is off.', 'rad/s'),
      pull(0.7),
    ],
  },
  {
    id: 'mpc', short: 'MPC', name: 'Model predictive control', tag: 'Simulate the futures, take the first step of the best',
    params: [
      P('hz', 'Horizon', 3, 30, 1, 16, 0, 'Steps of 50 ms to look ahead.', 'steps'),
      P('fmax', 'F max', 20, 250, 5, 120, 0, 'A limit every candidate plan must respect.', 'N'),
      P('wt', 'Wθ', 1, 300, 1, 100, 0, 'Cost of lean along the plan.'),
      P('wx', 'Wx', 0, 30, 0.5, 15, 1, 'Cost of distance from the target.'),
      P('wf', 'WF', 1, 100, 1, 20, 0, 'Cost of force.'),
      P('nc', 'Candidates', 20, 300, 10, 80, 0, 'Plans simulated every tick.'),
    ],
  },
  {
    id: 'fz', short: 'Fuzzy', name: 'Fuzzy logic', tag: 'Operator intuition as IF–THEN rules',
    params: [
      P('fmax', 'F max', 20, 200, 5, 100, 0, 'Force meant by "big".', 'N'),
      P('tw', 'θ width', 0.05, 0.6, 0.01, 0.3, 2, 'How many radians count as a small lean.', 'rad'),
      P('dw', 'θ̇ width', 0.2, 5, 0.1, 1.5, 1, 'How fast counts as a small swing.', 'rad/s'),
      pull(0.7),
    ],
  },
  {
    id: 'di', short: 'Inversion', name: 'Dynamic inversion', tag: 'Cancel the physics, then ask for better physics',
    params: [
      P('wn', 'ωn', 1, 20, 0.5, 6, 1, 'Speed of the dynamics you ask for.', 'rad/s'),
      P('zeta', 'ζ', 0.1, 2, 0.05, 0.8, 2, 'Damping you ask for. 0.7 barely overshoots.'),
      pull(0.8), fmax(150),
    ],
  },
  {
    id: 'mrac', short: 'MRAC', name: 'Model reference adaptive control', tag: 'Learns its own gains while it runs',
    params: [
      P('wm', 'ωm', 1, 12, 0.5, 6, 1, 'Speed of the reference model to imitate.', 'rad/s'),
      P('zm', 'ζm', 0.3, 1.5, 0.05, 0.8, 2, 'Damping of the reference model.'),
      P('gamma', 'γ', 0, 50, 0.5, 15, 1, 'Learning rate. 0 freezes the gains.'),
      pull(0.7), fmax(150),
    ],
  },
  { id: 'manual', short: 'Manual', name: 'You are the controller', tag: 'Hold left or right. How long can you last?', params: [] },
  { id: 'learn', short: 'Lessons', name: 'Lessons', tag: 'Fourteen short lessons', params: [] },
]
export const MODE = Object.fromEntries(MODES.map((m) => [m.id, m]))
export const defaults = (id) => ({ ...MODE[id].fixed, ...Object.fromEntries(MODE[id].params.map((p) => [p.key, p.def])) })
/** What is actually in the lab. Controllers know the friction but assume a 1 kg bob. */
export const PLANT_PARAMS = [
  P('b', 'Rail friction', 0, 3, 0.1, 1.5, 1, 'Drag on the cart. The controllers know this value.', 'N·s/m'),
  P('m', 'Bob mass', 0.3, 3, 0.1, 1, 1, 'Real mass on the rod. Every controller still assumes 1 kg.', 'kg'),
]
export const isEstimating = (id) => id === 'kf' || id === 'pf'
