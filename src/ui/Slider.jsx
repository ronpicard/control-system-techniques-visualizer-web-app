/** Range input with its value and a one-line meaning. `log` spreads the travel over decades. */
export function Slider({ spec, value, onChange, id }) {
  const { min, max, step, digits, unit, label, help, log } = spec
  const toPos = (v) => (Math.log(v / min) / Math.log(max / min)) * 1000
  const fromPos = (p) => Math.round((min * (max / min) ** (p / 1000)) / step) * step
  const pos = log ? toPos(value) : value
  const lo = log ? 0 : min
  const hi = log ? 1000 : max
  const shown = value.toFixed(digits)
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{shown}{unit && <i> {unit}</i>}</output>
      <input
        id={id} type="range" min={lo} max={hi} step={log ? 1 : step} value={pos}
        aria-valuetext={`${shown} ${unit}`} aria-describedby={help ? `${id}-help` : undefined}
        style={{ '--p': `${((pos - lo) / (hi - lo)) * 100}%` }}
        onChange={(e) => {
          const v = Number(e.target.value)
          onChange(Number((log ? fromPos(v) : v).toFixed(4)))
        }}
      />
      {help && <small id={`${id}-help`}>{help}</small>}
    </div>
  )
}
