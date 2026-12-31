import {
  BangFigure, BodeFigure, FuzzyFigure, InversionFigure, KalmanFigure, LoopFigure, LqrFigure, MpcFigure, MracFigure,
  ParticleFigure, PidFigure, PoleFigure, RaceFigure,
} from './figures.jsx'

const Eq = ({ children }) => <code className="eq">{children}</code>
const Terms = ({ children }) => <dl className="terms">{children}</dl>
const Term = ({ n, children }) => <><dt>{n}</dt><dd>{children}</dd></>

export const LESSONS = [
  {
    title: 'The feedback loop', tab: 'Feedback', try: 'pid',
    lead: 'Measure, compare, correct, repeat. Everything else in control theory is a better way of doing the third step.',
    body: (
      <>
        <LoopFigure />
        <p>Balance a broomstick on your palm. Your eyes are the sensor, your brain the controller, your arm the actuator and the broom the plant. “Keep it vertical” is the reference, and the tilt you see is the error.</p>
        <Terms>
          <Term n="Reference">What you want: upright, cart at the target.</Term>
          <Term n="Error">What you want minus what you measured. That minus sign is negative feedback. Flip it and every mistake feeds itself.</Term>
          <Term n="Controller">The part you swap when you change tab here.</Term>
          <Term n="Plant">Cart, pole, gravity and friction. You cannot change it, only push it.</Term>
          <Term n="Sensor">Perfect in most tabs, noisy in the Kalman and Particle tabs. A brilliant controller with a bad sensor loses to an average one with a good sensor.</Term>
        </Terms>
        <p>Without the feedback path you are balancing blindfolded. Feedback can also only fix what it measures: tell it nothing about the cart and the cart wanders off.</p>
      </>
    ),
  },
  {
    title: 'Stability and poles', tab: 'Poles', try: 'manual',
    lead: 'A pole is one number that says how one natural motion of the machine grows, dies or rocks.',
    body: (
      <>
        <PoleFigure />
        <p>Think of a ball on a landscape. In a valley it rolls back. On a hilltop the smallest nudge sends it away. On a flat plain it stays wherever you leave it.</p>
        <Terms>
          <Term n="Left half">The valley. Further left is faster. The time constant is 1 ÷ the distance from the axis.</Term>
          <Term n="Complex pair">A ball rocking in the valley. The real part sets how fast the rocking dies, the imaginary part how fast it rocks.</Term>
          <Term n="On the axis">The plain. The cart's position is one of these: move the whole machine a metre and nothing pulls it back.</Term>
          <Term n="Right half">The hilltop. This pendulum has a pole at about +3.0, so a lean doubles every 0.23 s.</Term>
          <Term n="Damping ratio ζ">0 rocks for ever. 0.7 overshoots by about 5% and settles. Above 1 it creeps home without overshoot.</Term>
        </Terms>
        <p>A controller's first job is to move every pole into the left half. Its second is to not overdo it.</p>
      </>
    ),
  },
  {
    title: 'Bode plots and margins', tab: 'Bode', try: 'lqr',
    lead: 'How far is this loop from squealing? Bode plots answer before the hardware does.',
    body: (
      <>
        <BodeFigure />
        <p>Stand a microphone too near its speaker and it howls: the sound comes back late, and loud enough to feed itself. Any feedback loop can do that. The plot sweeps every frequency and asks how much the loop amplifies (dB) and how late the answer comes back (degrees).</p>
        <Terms>
          <Term n="Crossover">Where the gain passes 0 dB, neither growing nor shrinking. This is roughly how fast the loop can react.</Term>
          <Term n="Phase margin">Extra lateness it can bear at crossover before it oscillates. Aim for more than 45°. Divide by the crossover frequency for the delay it survives in seconds.</Term>
          <Term n="Gain margin">How much the gain may change. Aim for a factor of two, 6 dB.</Term>
        </Terms>
        <p>Textbooks usually show stable plants, where only too much gain is dangerous. A falling pole also has a lower limit: too little gain and gravity wins. LQR promises at least 60° of phase margin, survives half its gain and has no upper limit, on paper. Motor lag and sample time are not on that paper.</p>
        <p>Good poles with thin margins work in simulation and fail in the lab.</p>
      </>
    ),
  },
  {
    title: 'PID', tab: 'PID', try: 'pid',
    lead: 'Present, past and future of one error. More than nine in ten industrial loops are this.',
    body: (
      <>
        <Eq>F = Kp·e + Ki·∫e dt + Kd·de/dt</Eq>
        <PidFigure />
        <Terms>
          <Term n="Proportional, the spring">Ten times the lean, ten times the push. A spring alone overshoots and swings.</Term>
          <Term n="Derivative, the damper">Pushes against speed. Like the shock absorber on a car, it takes the bounce out.</Term>
          <Term n="Integral, the memory">Notices what never quite goes away and slowly builds against it. In the plot, rail friction makes P + D creep off. I stops it. Too much and it wallows.</Term>
        </Terms>
        <h3>A tuning recipe</h3>
        <ol>
          <li>Set Ki and Kd to zero. Raise Kp until it holds but rings.</li>
          <li>Raise Kd until the ringing stops.</li>
          <li>Add just enough Ki to remove what is left.</li>
        </ol>
        <p>One input, one output is the limit. PID on the angle holds the pole up but never notices the cart leaving. The tab adds a second loop for that, called Cart pull.</p>
      </>
    ),
  },
  {
    title: 'State space and LQR', tab: 'LQR', try: 'lqr',
    lead: 'Stop turning gain knobs. Say what you care about and let the maths find the gains.',
    body: (
      <>
        <Eq>{'ẋ = A·x + B·F      F = −K·x\nJ = ∫ (xᵀQx + R·F²) dt\nAᵀP + PA − PBR⁻¹BᵀP + Q = 0\nK = R⁻¹BᵀP'}</Eq>
        <LqrFigure />
        <p>PID tuning is seasoning by taste. LQR is telling a nutritionist “less sugar, more protein” and getting the menu back. You set priorities, not gains.</p>
        <p><b>Where A and B come from.</b> Newton's laws for the cart and the bob give two coupled equations. Write them as four first-order ones, then replace sin θ with θ and cos θ with 1, which is fair near upright.</p>
        <p><b>Bellman's principle.</b> If the best route from New York to Los Angeles goes through Denver, then its Denver to Los Angeles part is the best route from Denver. Any leftover part of an optimal plan is itself optimal. The Riccati equation is that sentence in matrices. P is the cost still to come from any state, and K picks the force with the least cost now plus cost to come.</p>
        <p><b>The catch.</b> It is optimal for the straightened-out machine, with a perfect view of the state and no force limit. At large leans those excuses run out. MPC handles limits, and dynamic inversion handles the curves.</p>
      </>
    ),
  },
  {
    title: 'Kalman filters', tab: 'Kalman', try: 'kf',
    lead: 'A noisy sensor and an imperfect prediction, blended in exactly the right proportion.',
    body: (
      <>
        <KalmanFigure />
        <p>Before looking, the filter predicts where the pole should be. That guess has a spread. Then the reading arrives with a spread of its own. Multiply the two curves and the result is narrower than either: two poor witnesses make one good one.</p>
        <Terms>
          <Term n="Kalman gain">How far to move from the prediction towards the reading. It comes from the two spreads and is not tuned by hand.</Term>
          <Term n="Covariance P">The filter's own estimate of its error. It grows while predicting and shrinks with each reading.</Term>
          <Term n="Hidden states">It never measures how fast the pole swings. It infers that from how the angle changes and what physics allows.</Term>
          <Term n="EKF">Replaces the curved physics with a straight line at each step.</Term>
          <Term n="UKF">Pushes a few chosen points through the true curve instead. Better when the bend matters.</Term>
        </Terms>
        <p>For a linear machine with Gaussian noise this is the best possible estimator, and it can be designed separately from the controller. Joined to LQR it is called LQG. One warning: the join loses LQR's guaranteed margins.</p>
      </>
    ),
  },
  {
    title: 'Particle filters', tab: 'Particles', try: 'pf',
    lead: 'When one bell curve cannot describe what you believe, use a crowd.',
    body: (
      <>
        <ParticleFigure />
        <p>You lost your phone in a park. A Kalman filter says “near the bench, give or take ten metres”. A particle filter sends two hundred friends. Someone hears it ring in the east. Friends there get excited, the rest give up and walk over.</p>
        <ol>
          <li><b>Predict.</b> Push every guess through the physics, plus a little noise.</li>
          <li><b>Weigh.</b> Guesses that explain the reading count for more.</li>
          <li><b>Resample.</b> Copy heavy guesses, drop light ones.</li>
        </ol>
        <p>Panel 4 is the superpower: an ambiguous reading leaves two clusters, and the filter carries both until more evidence arrives. One Gaussian can only average them, and would put the phone in the pond between.</p>
        <Terms>
          <Term n="N effective">How many guesses still carry weight. Near 1 the crowd has collapsed onto one opinion.</Term>
          <Term n="The curse">Four dimensions are easy. The number of particles needed grows roughly exponentially with dimension, so a hundred is hopeless without tricks.</Term>
        </Terms>
      </>
    ),
  },
  {
    title: 'Bang-bang and sliding mode', tab: 'Bang-bang', try: 'bb',
    lead: 'Full left or full right, chosen by one line in the phase plane.',
    body: (
      <>
        <Eq>{'s = θ̇ + λ·(θ − θ_lean)\nF = F_max · sign(s)'}</Eq>
        <BangFigure />
        <p>Imagine a boat whose tiller only goes hard over. You slam one way, watch it turn, and slam back before it overshoots.</p>
        <Terms>
          <Term n="Sliding line">s = 0 is the set of states where the lean is already dying at rate λ. The controller only asks which side it is on.</Term>
          <Term n="Reaching, then sliding">First it drives to the line. Then it hugs it, switching many times a second.</Term>
          <Term n="Chatter">That switching. A deadband makes a quiet zone, at the price of a small wobble.</Term>
          <Term n="Robustness">On the line the motion depends on λ alone, not on mass. Get the bob wrong by half and little changes, as long as the motor is strong enough.</Term>
        </Terms>
        <p>Watch the force plot. LQR feathers the throttle. Bang-bang stamps on it.</p>
      </>
    ),
  },
  {
    title: 'Model predictive control', tab: 'MPC', try: 'mpc',
    lead: 'Play the next second forward many times, take one step of the best version, and do it all again.',
    body: (
      <>
        <MpcFigure />
        <p>A chess player thinks several moves ahead, plays one, then thinks again. PID reacts to now. LQR has solved the endless game in advance, but only for a straight-line world without limits. MPC solves a short game afresh each tick with the real rules.</p>
        <ol>
          <li>Invent candidate force plans.</li>
          <li>Simulate each through the nonlinear physics.</li>
          <li>Score lean, distance and force, plus the cost of whatever state it ends in.</li>
          <li>Apply the first instant of the winner. Repeat.</li>
        </ol>
        <Terms>
          <Term n="Why only the first step?">Predictions go stale. A fresh plan from a fresh measurement is feedback.</Term>
          <Term n="Limits">A plan that breaks one is never considered. Track ends or rate limits go in the same way.</Term>
          <Term n="Terminal cost">Without it a short horizon is short-sighted and may let the pole fall later. This one uses LQR's cost to come.</Term>
          <Term n="The price">The default runs 80 plans × 16 steps, about 1,300 simulated steps, every tick.</Term>
        </Terms>
        <p>It began in oil refineries, where a plan every minute was enough, and now steers cars and walking robots.</p>
      </>
    ),
  },
  {
    title: 'Fuzzy logic', tab: 'Fuzzy', try: 'fz',
    lead: 'Ask an expert what they do, write it as rules, and blend the rules smoothly.',
    body: (
      <>
        <FuzzyFigure />
        <p>“What do you do when it leans a lot to the right and is still going?” “Push hard right, get under it.” That is a rule: IF θ is PB AND θ̇ is PS THEN force is PB.</p>
        <Terms>
          <Term n="Fuzzify">Is 22 °C warm or comfortable? Partly both. A lean of 0.10 rad is 33% “positive small” and 67% “zero” with the default width.</Term>
          <Term n="Rules">Each pair of labels names a force. Several rules fire together, each as strong as its conditions.</Term>
          <Term n="Defuzzify">The answer is the average of the forces they ask for, weighted by strength. A few coarse rules give a smooth force.</Term>
          <Term n="Width">Narrow triangles act like a switch. Wide ones act like a gentle PD controller.</Term>
        </Terms>
        <p>The Sendai subway has braked this way since 1987, and cement kilns, cameras and washing machines used it too: jobs where a good operator existed but a good model did not.</p>
      </>
    ),
  },
  {
    title: 'Dynamic inversion', tab: 'Inversion', try: 'di',
    lead: 'If you know the physics exactly, you can cancel it and put nicer physics in its place.',
    body: (
      <>
        <InversionFigure />
        <p>Picture a car whose steering is backwards and gets more so as you turn. Fit an adapter that undoes the linkage exactly and it drives like any other car. You then steer the easy car.</p>
        <p>First wish for a spring and damper. Then solve the full equations backwards for the force that gives that acceleration. sin θ, cos θ and θ̇² all appear in the answer, and all cancel in the machine.</p>
        <Terms>
          <Term n="Good for">Large angles. LQR's straight line is 11% off at 45°. Inversion has no such error.</Term>
          <Term n="Not good for">A wrong model. The cancelling is only as good as your masses and friction. It also fails near 90°, where cos θ is zero and no force on the cart can turn the pole.</Term>
          <Term n="Hidden motion">It cancels θ only. Where the cart goes is left over, so this app adds the cart loop on top.</Term>
        </Terms>
        <p>It flies: the F-35 uses it, after years on research aircraft such as the X-36. It is often paired with an adaptive part that mops up what the model got wrong.</p>
      </>
    ),
  },
  {
    title: 'Model reference adaptive control', tab: 'MRAC', try: 'mrac',
    lead: 'Show it what good looks like, and let it change its own gains until it matches.',
    body: (
      <>
        <MracFigure />
        <p>Learning to ride a bicycle, you know how it should feel, and early on it does not. Each wobble teaches you a correction. MRAC does that sixty times a second.</p>
        <Eq>{'reference  θ̈m = −2ζmωm·θ̇m − ωm²·θm\nerror      e = θ − θm\nlearn      K̇p = +γ·ε·θ     K̇d = +γ·ε·θ̇'}</Eq>
        <Terms>
          <Term n="Reference model">An imaginary, well-behaved pendulum running beside the real one. It is the blue ghost in the tab.</Term>
          <Term n="The update">If the pole leans right and further than the model, the push was too weak, so gain goes up. ε mixes the error and its rate in the proportion that a Lyapunov function proves safe.</Term>
          <Term n="γ">Learning rate. Too low learns nothing useful in time. Too high chases noise and overshoots.</Term>
          <Term n="Excitation">It learns only while something happens. A pole at rest teaches nothing.</Term>
        </Terms>
        <p>The older MIT rule simply follows the gradient of the squared error and can go unstable at high γ. The Lyapunov version avoids that when the model's structure is right. Similar methods were flown on the tailless X-36 and on guided bombs whose shape varies from kit to kit.</p>
      </>
    ),
  },
  {
    title: 'When to use what', tab: 'Compare', try: 'mpc',
    lead: 'Nine controllers, one shove. Nothing wins every column.',
    body: (
      <>
        <RaceFigure />
        <div className="scroll-x">
          <table className="data words">
            <thead><tr><th>Method</th><th>Reach for it when</th><th>Watch out for</th></tr></thead>
            <tbody>
              {[
                ['PID', 'One input, one output, little time', 'Blind to everything but its error'],
                ['LQR', 'Several states, good sensors, decent linear model', 'Ignores limits, needs the full state'],
                ['LQR + EKF', 'Noisy sensors, gentle curves', 'Poor when the straight line is a bad fit'],
                ['LQR + UKF', 'Noisy sensors, stronger curves', 'Still one bell curve'],
                ['LQR + particles', 'Beliefs with several peaks', 'Work grows fast with dimension'],
                ['Bang-bang', 'On/off actuators, uncertain mass', 'Chatter, wasted energy'],
                ['MPC', 'Hard limits, known future', 'Computing time, needs a model'],
                ['Fuzzy', 'An expert but no model', 'Rule count, no proof of stability'],
                ['Inversion', 'Accurate model, large angles', 'Model errors go straight through'],
                ['MRAC', 'Parameters that drift', 'Clumsy while learning, needs motion'],
                ['You', 'Learning', 'About 0.2 s of delay'],
              ].map(([a, b, c]) => <tr key={a}><th scope="row">{a}</th><td>{b}</td><td>{c}</td></tr>)}
            </tbody>
          </table>
        </div>
      </>
    ),
  },
  {
    title: 'In the real world', tab: 'Real world', try: 'lqr',
    lead: 'Real machines stack these methods: a filter underneath, a fast loop in the middle, a planner on top.',
    body: (
      <ul className="world">
        {[
          ['Rocket landing', 'Falcon 9 solves a convex optimisation on board to plan its descent. It is a close relative of MPC.'],
          ['Balancing scooters', 'Sensor fusion estimates the lean, then a PD or LQR style loop drives the wheels under the rider. It is this app on wheels.'],
          ['Multirotor drones', 'A Kalman filter fuses gyro, accelerometer and GPS. Nested PID loops hold attitude, the innermost often at 1 kHz or more.'],
          ['Satellites', 'Reaction wheels under linear state feedback for fine pointing. On/off thrusters, bang-bang style, for big moves.'],
          ['Factories', 'More than 90% of loops are PID. MPC sits above them in refineries and tells them what to aim for.'],
          ['Walking robots', 'MPC plans foot forces a fraction of a second ahead, and a faster loop turns them into joint torques.'],
          ['Sendai subway', 'Fuzzy control has started and stopped trains since 1987.'],
          ['Fighter aircraft', 'Dynamic inversion on the F-35. Adaptive control has been flight tested to cope with damage and failures.'],
        ].map(([a, b]) => <li key={a}><h3>{a}</h3><p>{b}</p></li>)}
      </ul>
    ),
  },
]
