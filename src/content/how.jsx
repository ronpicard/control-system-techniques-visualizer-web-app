const Eq = ({ children }) => <code className="eq">{children}</code>
const Term = ({ n, children }) => <><dt>{n}</dt><dd>{children}</dd></>

/** What each method does, in the order it does it. Equations match src/sim/controllers.js. */
export const HOW = {
  pid: (
    <>
      <Eq>F = Kp·e + Ki·∫e dt + Kd·θ̇{'\n'}e = θ − θ_lean</Eq>
      <dl className="terms">
        <Term n="P, the spring">Pushes in proportion to the lean. Alone it overshoots and swings for ever.</Term>
        <Term n="I, the memory">Adds up lean that will not go away and leans on it harder. Here it also has to beat rail friction. Too much makes slow wallowing.</Term>
        <Term n="D, the damper">Pushes against fast motion, which is what kills the swing.</Term>
      </dl>
      <h3>Try this</h3>
      <ol>
        <li>Set Ki, Kd and Cart pull to 0. Lower Kp until it falls: below about (M+m)·g ≈ 29 N/rad the spring is weaker than gravity.</li>
        <li>Raise Kp. It stays up but rings.</li>
        <li>Raise Kd until the ringing stops.</li>
        <li>Set Cart pull back to 0.6 and the cart comes home.</li>
      </ol>
      <p>PID watches one error. Textbook PID on the angle does not know where the cart is, so it drifts away. The outer loop here fixes that by asking for a small lean towards the target: two loops, one inside the other.</p>
    </>
  ),
  lqr: (
    <>
      <Eq>{'F = −K·x\nx = [position, speed, lean, lean rate]\nJ = ∫ (xᵀQx + R·F²) dt'}</Eq>
      <p>You do not choose gains. You choose what hurts: Qθ prices lean, Qx prices distance, R prices force. The Riccati equation then returns the one gain vector K with the lowest total cost J.</p>
      <dl className="terms">
        <Term n="Qθ up">Snaps upright harder.</Term>
        <Term n="Qx up">Comes back to the target sooner, and leans more to do it.</Term>
        <Term n="R up">Gentler and cheaper. Even as R grows without limit the gains do not reach zero: standing still upright has a minimum price.</Term>
        <Term n="F max">Clips the answer afterwards. LQR never knew about the limit. MPC does.</Term>
      </dl>
      <p>“Optimal” is exact but narrow: no other controller has a lower J for this Q and R, on the linear model, with every state measured perfectly. As a bonus the loop always has at least 60° of phase margin and survives losing half its gain.</p>
    </>
  ),
  kf: (
    <>
      <Eq>{'predict  x⁻ = f(x, F)\n         P⁻ = A·P·Aᵀ + Q\nweigh    K = P⁻Hᵀ·(H·P⁻·Hᵀ + S)⁻¹\ncorrect  x = x⁻ + K·(z − H·x⁻)\n         P = (I − K·H)·P⁻'}</Eq>
      <p>The sensors read cart position and lean, both noisy, and neither rate. The filter predicts with physics, compares with the reading, and moves part of the way. How far depends on which it trusts more.</p>
      <dl className="terms">
        <Term n="Sensor σ">Real noise on the reading (grey dots). The filter is told this value.</Term>
        <Term n="Process σ">How wrong the filter thinks its physics is. High follows the sensor and jitters. Low is smooth and slow to notice a shove.</Term>
        <Term n="EKF">Linearises the physics at the current estimate. Fast.</Term>
        <Term n="UKF">Sends nine chosen points through the real equations and refits a bell curve. No Jacobian, and better when the curve matters.</Term>
      </dl>
      <p>Shove it. The dashed teal estimate lags, because nobody told the filter about your hand. A gate then notices readings the filter calls near-impossible and widens its doubt for that step.</p>
      <p>The shaded band in “Estimate error” is what the filter claims as 2σ. An honest filter stays inside it about 95% of the time.</p>
    </>
  ),
  pf: (
    <>
      <Eq>{'move    xᵢ = f(xᵢ, F) + noise\nweigh   wᵢ ∝ wᵢ·p(z | xᵢ)\nresample when N_eff = 1 / Σwᵢ² < N/2'}</Eq>
      <p>Instead of one bell curve, keep hundreds of complete guesses. Push each through the real physics, then trust each by how well it explains the reading. Copy the good ones and drop the bad.</p>
      <dl className="terms">
        <Term n="Particles">More guesses, steadier estimate, more work. At 50 it gets nervous.</Term>
        <Term n="N effective">How many guesses still matter. When it falls below half, the filter resamples.</Term>
        <Term n="Process σ">Fresh spread each step. Too little and every particle becomes a copy of one mistake.</Term>
      </dl>
      <p>The strength is shape. A particle cloud can hold two separate answers at once, which a Kalman filter cannot. On this machine the belief really is one lump, so the Kalman filter does as well for far less work. That is worth seeing too.</p>
    </>
  ),
  bb: (
    <>
      <Eq>{'s = θ̇ + λ·(θ − θ_lean)\nF = +F_max if s > deadband\n    −F_max if s < −deadband, else 0'}</Eq>
      <p>One question, asked 240 times a second: which side of the line s = 0 am I on? Then full force towards it. On the line, θ̇ = −λθ, so the lean dies away at rate λ whatever the bob weighs.</p>
      <dl className="terms">
        <Term n="F max">Must beat gravity at the largest lean you want to survive.</Term>
        <Term n="λ">Slope of the line. Steeper is faster, until the motor cannot hold the state on it.</Term>
        <Term n="Deadband">Turns the motor off near the line. At 0 you see raw chatter, which real gearboxes hate.</Term>
      </dl>
      <p>It barely needs a model. Drag the bob mass to 3 kg and it still works. The price is wasted energy and a rattling actuator. Spacecraft thrusters, which are only ever on or off, are controlled in this family.</p>
    </>
  ),
  mpc: (
    <>
      <Eq>{'min  Σ (Wθ·θ² + Wx·x² + WF/100·F²)·Δt\n     + x_NᵀP·x_N\nwith |F| ≤ F_max at every step'}</Eq>
      <ol>
        <li>Invent many force plans: last tick's plan, an LQR guess, and random variations on the best so far.</li>
        <li>Roll each through the nonlinear physics (the blue fan).</li>
        <li>Score them, keep the cheapest (bright teal).</li>
        <li>Apply its first instant. Throw the rest away and start again.</li>
      </ol>
      <dl className="terms">
        <Term n="Horizon">50 ms steps to look ahead. The last term prices everything after it, so even a short horizon stays stable.</Term>
        <Term n="F max">Built into every plan. Lower it to 40 N: the planner starts early instead of being clipped late.</Term>
        <Term n="Candidates">More plans, closer to the true optimum, more work.</Term>
      </dl>
      <p>Replanning every tick is what turns prediction into feedback. Industrial MPC solves the same problem with an optimiser instead of random plans.</p>
    </>
  ),
  fz: (
    <>
      <Eq>{'IF   lean is PS AND rate is PB\nTHEN force is PB\n\nF = Σ(strength·force) / Σ strength'}</Eq>
      <ol>
        <li><b>Fuzzify.</b> A lean is not “small” or “big” but, say, 67% small and 33% zero.</li>
        <li><b>Fire rules.</b> A 5×5 table holds what an operator would do. Up to four cells apply at once, each as strong as its two conditions multiplied.</li>
        <li><b>Defuzzify.</b> Average the forces they ask for, weighted by strength.</li>
      </ol>
      <dl className="terms">
        <Term n="θ width, θ̇ width">What counts as small. Narrow behaves like bang-bang, wide like a gentle PD.</Term>
        <Term n="F max">The force that “big” stands for.</Term>
      </dl>
      <p>No equations of motion anywhere, only experience written down. The cost is that nothing proves it stable, and the table grows fast: four inputs would need 625 rules.</p>
    </>
  ),
  di: (
    <>
      <Eq>{'want    θ̈* = −2ζωn·θ̇ − ωn²·(θ − θ_lean)\n\ncancel  F = (M+m)·g·tanθ\n          − l·(M+m·sin²θ)·θ̈* / cosθ\n          − m·l·θ̇²·sinθ + b·ẋ'}</Eq>
      <p>Pick the motion you would like, a tidy spring and damper. Then solve the real equations backwards for the force that produces exactly that. The sines and cosines cancel, and what is left is linear.</p>
      <dl className="terms">
        <Term n="ωn">How fast the ideal spring is.</Term>
        <Term n="ζ">Its damping. 0.7 overshoots by about 5%, 1 not at all.</Term>
        <Term n="F max">If the cancelling force is larger than the motor, the cancellation is gone.</Term>
      </dl>
      <p>It holds at 40° as well as at 4°, short of 90° where cosθ = 0 and pushing the cart no longer turns the pole.</p>
      <p>The weakness is trust. It knows the friction, but it assumes a 1 kg bob. Make the bob heavier and the cancellation is wrong by exactly that much.</p>
    </>
  ),
  mrac: (
    <>
      <Eq>{'model  θ̈m = −2ζmωm·θ̇m\n             − ωm²·(θm − θ_lean)\nforce  F = Kp·θ + Kd·θ̇ − Kr·θ_lean + b·ẋ\nlearn  K̇p = +γ·ε·θ,  ε from e = θ − θm'}</Eq>
      <p>The only controller here that changes its own gains. It starts too gentle on purpose. A reference model (blue ghost) shows how a good pendulum would move, and the gap between the two drives the learning.</p>
      <dl className="terms">
        <Term n="γ">Learning rate. 0 freezes it. High learns in one shove but can overshoot.</Term>
        <Term n="ωm, ζm">The behaviour to imitate.</Term>
      </dl>
      <h3>Try this</h3>
      <p>Shove it five times and watch the gains climb and each swing get smaller. Then set γ to 0, press restart, and shove again: it never improves.</p>
      <p>The rule adds gain when the pole leans further than the model did in the same direction. It comes from a Lyapunov function, which is what shows the error shrinks rather than hopes. Learning only happens while something moves: no motion, no information.</p>
    </>
  ),
  manual: (
    <>
      <p>Hold ← or → (or the buttons) to drive the motor. The force builds the longer you hold.</p>
      <h3>Why it is hard</h3>
      <p>Left alone the lean doubles about every 0.23 s. A person needs roughly 0.2 s just to react, so by the time you move, the lean is already 1.8 times what you saw. You survive by predicting, not reacting. That is what the D term, the Kalman filter and MPC do.</p>
      <h3>Tips</h3>
      <ol>
        <li>Push towards the lean, so the cart gets under the bob.</li>
        <li>Let go early. Short taps beat long holds.</li>
        <li>Slow time to 0.5× or 0.25× and it becomes easy. Delay relative to the machine is what matters.</li>
      </ol>
    </>
  ),
}
