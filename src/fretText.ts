import { i18n } from './i18n'

export function positionLabel(string: number, fret: number) {
  return i18n.t(fret ? 'position' : 'openString', { ns: 'instrument', string, fret })
}
