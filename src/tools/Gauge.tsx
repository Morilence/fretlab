// Both dials share a semicircle. Values run from the low end on the left to the high end on the right.
export default function Gauge({
  ticks,
  value,
  accents,
  division = 1,
}: {
  ticks: number
  value: number | null
  accents?: number[]
  division?: number
}) {
  return (
    <svg className="tl-dial" viewBox="0 0 400 200" aria-hidden="true">
      <path d="M 22 188 A 178 178 0 0 1 378 188" pathLength={100} />
      {!accents && <path className="tl-target" d="M 22 188 A 178 178 0 0 1 378 188" pathLength={100} />}
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const major = i % (accents ? division : 5) === 0
        return (
          <line
            key={i}
            x1="200"
            x2="200"
            y1="18"
            y2={major ? 32 : 24}
            transform={`rotate(${(i / ticks - 0.5) * 180} 200 188)`}
            className={major ? 'major' : ''}
          />
        )
      })}
      {accents?.map((beat) => (
        <path
          key={beat}
          className="tl-accent"
          d="M 22 188 A 178 178 0 0 1 378 188"
          pathLength={100}
          strokeDasharray={`${(100 * division) / ticks - 1} 100`}
          strokeDashoffset={-(100 * beat * division) / ticks - 0.5}
        />
      ))}
      {value !== null && (
        <g className="tl-needle" style={{ transform: `rotate(${(value - 0.5) * 180}deg)` }}>
          <line x1="200" x2="200" y1="10" y2="35" />
          <circle cx="200" cy="10" r="5" />
        </g>
      )}
    </svg>
  )
}
