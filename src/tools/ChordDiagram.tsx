import { useTranslation } from 'react-i18next'
import { pitch, spell } from '../music'

export default function ChordDiagram({
  frets,
  pitches,
  steps,
  root,
  step,
  first,
  barre,
  fingers,
  highlight,
  sound,
}: {
  frets: number[]
  pitches: number[]
  steps: number[]
  root: number
  step: number
  first: number
  barre: boolean
  fingers: string
  highlight: number
  sound: (i: number) => void
}) {
  const { t } = useTranslation('tools')
  const base = first || 1
  const x = (i: number) => 36 + i * 42
  const y = (fret: number) => 54 + (fret - base) * 45
  return (
    <div className="tl-diagram">
      <svg viewBox="0 0 282 252" aria-label={t('diagram')}>
        {[0, 1, 2, 3, 4].map((row) => (
          <g key={row}>
            <line
              x1="36"
              x2="246"
              y1={31.5 + 45 * row}
              y2={31.5 + 45 * row}
              stroke={row === 0 && !first ? '#e7e9e8' : '#66696e'}
              strokeWidth={row === 0 && !first ? 6 : 2}
            />
            {row < 4 && (
              <text x="10" y={y(row + base) + 5} fill="#abadb5">
                {row + base}
              </text>
            )}
          </g>
        ))}
        {frets.map((fret, i) => (
          <g key={i}>
            <line
              x1={x(i)}
              x2={x(i)}
              y1="32"
              y2="212"
              stroke={
                highlight === i || (highlight === -2 && fret >= 0)
                  ? 'var(--lime)'
                  : steps[i] === step
                    ? 'var(--purple)'
                    : '#8b8d92'
              }
              strokeWidth={3.6 - i * 0.46}
            />
            {fret <= 0 && (
              <text x={x(i)} y="18" fill={fret ? '#858890' : '#f6f6f6'} fontSize="20">
                {fret ? '×' : '○'}
              </text>
            )}
            {fret >= 0 && (
              <text
                x={x(i)}
                y="238"
                fontWeight={650}
                fontSize="17"
                fill={
                  highlight === i || highlight === -2
                    ? 'var(--lime)'
                    : steps[i] === step
                      ? 'var(--purple)'
                      : '#dddfe2'
                }
              >
                {spell(root, steps[i])}
              </text>
            )}
          </g>
        ))}
        {barre && (
          <line
            x1={x(fingers.indexOf('1'))}
            x2={x(fingers.lastIndexOf('1'))}
            y1={y(base)}
            y2={y(base)}
            strokeWidth="29"
            stroke="var(--lime)"
            strokeLinecap="round"
          />
        )}
        {frets.map(
          (fret, i) =>
            fret > 0 && (
              <g key={i}>
                <circle
                  cx={x(i)}
                  cy={y(fret)}
                  r="15"
                  fill={steps[i] === step ? 'var(--purple)' : 'var(--lime)'}
                />
                <text x={x(i)} y={y(fret) + 5} fontSize="16" fontWeight={750} fill="#17200d">
                  {fingers[i]}
                </text>
              </g>
            )
        )}
      </svg>
      {pitches.map(
        (midi, i) =>
          midi >= 0 && (
            <button
              key={i}
              style={{ left: ((x(i) - 21) / 282) * 100 + '%' }}
              aria-label={t('hearString', {
                string: 6 - i,
                pitch: pitch(midi, spell(root, (midi - root) % 12)),
              })}
              onClick={() => sound(i)}
            />
          )
      )}
    </div>
  )
}
