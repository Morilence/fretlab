import type { TFunction } from 'i18next'
import type { Take } from './useJamSession'

export function noteCount(t: TFunction, n: number) {
  return t(n === 1 ? 'note' : 'notes', { n })
}

export function exportSolo(
  t: TFunction,
  title: string,
  take: Take,
  bars: number,
  bpm: number,
  chords: string[]
) {
  const lines = [
    'FretLab · ' + title + ' · ' + t('bars', { bars }) + ' · ' + bpm + ' BPM',
    t('exportLegend') + ' · ' + chords.join(' → '),
    '',
  ]
  for (let bar = 0; bar < bars; bar++) {
    lines.push(t('bar', { bar: bar + 1 }) + ' · ' + chords[bar % 4])
    lines.push('   ' + [1, 2, 3, 4].map((n) => String(n).padEnd(18)).join(''))
    for (const [s, name] of ['e', 'B', 'G', 'D', 'A', 'E'].entries()) {
      const cells = Array<string>(24).fill('---')
      for (const { tick, spot } of take) {
        if (Math.floor(tick / 24) === bar && s === spot.s) cells[tick % 24] = String(spot.f).padEnd(3, '-')
      }
      lines.push(name + ' |' + cells.join('') + '|')
    }
    lines.push('')
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' }))
  link.download = t('filename', { title: title.replace(' · ', '-'), bars, bpm, notes: take.length })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
