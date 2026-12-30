import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RotateCcw } from 'lucide-react'
import { keys } from '../harmonize'
import { Select } from '../ui'
import { Term } from '../Theory'
import type { HarmonyModel } from './useHarmony'
type Props = { model: HarmonyModel; comparing: boolean; onStop: () => void; noteName: (n: number) => string }
export function KeySelector({ model, comparing, onStop, noteName }: Props) {
  const { t } = useTranslation('tab')
  const { key, melody } = model
  const label = (k: typeof key) => t(k.minor ? 'minorKey' : 'majorKey', { tonic: k.tonic })
  const keyLabel = label(key)
  const sparse = melody.pitches.length < 3 || melody.attacks < 3
  const manual = model.tonality >= 0
  const [previousKey, setPreviousKey] = useState<number>()
  const suspended = Object.values(model.pins).filter(
    (name) => name && !key.chords.some((c) => c.name === name)
  )
  const evidence =
    melody.pitches.length < 3
      ? t('sparseNotes', {
          count: melody.pitches.length,
          notes: melody.pitches.map(noteName).join(t('separator')),
        })
      : t('sparseSlots', { count: melody.attacks })
  const scale = key.pitches.map((n) => 48 + n + (n < key.pitches[0] ? 12 : 0))
  const relative = key.chords[key.chords[0].name.endsWith('m') ? 2 : 5]
  return (
    <>
      <div className="hm-key">
        {comparing ? (
          <Term topic="key" label={t('whyEstimate')} onOpen={onStop} detail={t('sparseHint', { evidence })} />
        ) : (
          <Term
            topic="key"
            label={manual ? t('manualKey') : t('key')}
            onOpen={onStop}
            root={key.pitches[0]}
            tonic={key.chords[0].tones[0]}
            pitches={scale}
            detail={
              (sparse ? t('manualKeyHint', { evidence }) : manual ? '' : t('autoKeyHint')) +
              t('keyHint', {
                key: keyLabel,
                notes: key.chords.map((c) => c.tones[0]).join(t('separator')),
                relative: t(relative.name.endsWith('m') ? 'relativeMinor' : 'relativeMajor', {
                  name: relative.tones[0],
                }),
                tonic: key.chords[0].tones[0],
                other: relative.tones[0],
              })
            }
          />
        )}
        <Select
          label={t('key')}
          value={model.tonality + 1}
          options={[
            t(sparse ? 'suggestedKey' : 'estimatedKey', { key: label(keys[melody.estimate]) }),
            ...keys.map(label),
          ]}
          onChange={(value) => {
            onStop()
            setPreviousKey(model.tonality)
            model.chooseKey(value - 1)
          }}
        />
      </div>
      {suspended.length > 0 && (
        <div className="hm-key-note">
          <span>{t('suspended', { count: suspended.length })}</span>
          {previousKey !== undefined && previousKey !== model.tonality && (
            <button
              className="hm-undo"
              onClick={() => {
                onStop()
                model.chooseKey(previousKey)
                setPreviousKey(undefined)
              }}
            >
              <RotateCcw size={13} /> {t('undoKey')}
            </button>
          )}
        </div>
      )}
    </>
  )
}
