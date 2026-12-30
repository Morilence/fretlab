import { i18n } from '../i18n'
import { tracks } from '../analysis'
import { memory, strings, timestamp, type Draft, type Origin } from './draft'
export function downloadTab({ steps, bpm, quarters }: Draft, chords?: string[], preview?: Origin) {
  const { recording } = memory
  const t = i18n.getFixedT(null, 'tab')
  const rows = [t('tabHeader', { bpm }), '']
  if (preview)
    rows.push(
      t('tabSource', {
        track: tracks[preview.track],
        range: timestamp(preview.start) + ' – ' + timestamp(preview.end),
        offset: preview.offset.toFixed(2),
      }) + (preview.easy ? '  ·  ' + t('tabEasy') : ''),
      ''
    )
  if (quarters.some(Boolean)) rows.push(t('tabHold'), '')
  if (chords) rows.push(t('tabChords'), '')
  for (let index = 0; index < steps.length; index += 16) {
    if (preview)
      rows.push(
        t('tabBar', { bar: index / 8 + 1 }) +
          '  ·  ' +
          timestamp(preview.start + preview.offset + (index * 30) / bpm)
      )
    const chunk = steps.slice(index, index + 16)
    const bar = chunk
      .map((_, i) => (i % 2 ? ' &  ' : ` ${(i % 8) / 2 + 1}  `) + (i % 8 === 7 ? ' ' : ''))
      .join('')
    if (chords)
      rows.push(
        '  ' +
          chords
            .slice(index / 8, index / 8 + 2)
            .map((c) => c.padEnd(33))
            .join('')
            .trimEnd()
      )
    rows.push('  ' + bar)
    strings.forEach((label, s) => {
      rows.push(
        label +
          '|' +
          chunk
            .map((step, i) => {
              const hold = i % 2 && quarters[(index + i - 1) / 2] && chunk[i - 1][s] !== null
              return String(step[s] ?? (hold ? '~' : '')).padStart(2, '-') + '--' + (i % 8 === 7 ? '|' : '')
            })
            .join('')
      )
    })
    rows.push('')
  }
  const url = URL.createObjectURL(new Blob([rows.join('\r\n')], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  const name =
    preview && recording
      ? recording.file.name
          .replace(/\.[^.]+$/, '')
          .replace(/[<>:"/\\|?*]/g, '-')
          .slice(0, 64)
      : 'FretLab'
  const part = preview
    ? '-' + tracks[preview.track] + '-' + preview.start.toFixed(1) + '-' + preview.end.toFixed(1) + 's'
    : ''
  link.download = name + part + '-' + bpm + 'bpm' + (chords ? '-' + t('chordFile') : '') + '.txt'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
