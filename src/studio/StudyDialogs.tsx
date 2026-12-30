import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUpRight, BookOpen, Check, CircleHelp, Guitar, Minus, Plus } from 'lucide-react'
import { Modal, Select } from '../ui'
import { Term } from '../Theory'
import { NoteLabels } from '../NoteLabels'
import { audio } from '../audio'
import { degrees, names, scales, spell } from '../music'
import { isChord } from './study'
import type { Choice, Study } from './useStudy'

export function StudyPicker({
  root,
  mode,
  coach,
  choose,
  close,
}: Choice & { coach: boolean; choose: (choice: Choice) => void; close: () => void }) {
  const { t } = useTranslation('studio')
  const [draft, edit] = useState({ root, mode })
  const changed = draft.root !== root || draft.mode !== mode
  const draftChord = isChord(draft.mode)
  return (
    <Modal title={t('choose')} close={() => close()}>
      <div className="study-list">
        <div className="tone-choice">
          <Select
            label={t('key')}
            options={names}
            value={draft.root}
            onChange={(value) => edit({ ...draft, root: value })}
          />
          <Select
            label={draftChord ? t('chord') : t('scale')}
            options={scales.map((s) => s.name)}
            value={draft.mode}
            onChange={(value) => edit({ ...draft, mode: value })}
          />
        </div>
        {draft.mode !== 13 && (
          <div className="study-notes">
            {scales[draft.mode].steps.map((step, i) => (
              <button
                key={step}
                onClick={() => audio.note((draft.root >= 4 ? draft.root + 48 : draft.root + 60) + step)}
                title={t('preview')}
              >
                <b>{spell(draft.root, step)}</b>
                {i === 0
                  ? draftChord
                    ? t('root')
                    : t('tonic')
                  : t('scaleDegree', { degree: degrees[step] })}
              </button>
            ))}
          </div>
        )}
        <p>{t('tip' + draft.mode)}</p>
        <div className="study-links row">
          <a
            className="text-link"
            href={
              '#/courses/' +
              (draftChord ? (draft.mode > 9 ? 11 : 8) : draft.mode === 13 ? 1 : draft.mode <= 1 ? 14 : 12)
            }
          >
            <BookOpen />
            {draftChord
              ? t('chordLesson')
              : draft.mode === 13
                ? t('fretLesson')
                : draft.mode <= 1
                  ? t('improvise')
                  : t('scales')}
            <ArrowUpRight />
          </a>
          {draftChord && (
            <a className="text-link" href={'#/tools/chords?root=' + draft.root + '&type=' + (draft.mode - 8)}>
              <Guitar />
              {t('shapes')}
              <ArrowUpRight />
            </a>
          )}
        </div>
        <div className="study-apply row">
          {changed && coach && <span>{t('willEnd')}</span>}
          <button className="outline" onClick={() => close()}>
            {t('cancel')}
          </button>
          <button
            className="primary"
            onClick={() => {
              if (changed) choose(draft)
              close()
            }}
          >
            <Check size={16} />
            {t('apply')}
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function StudyOptions({ study, close }: { study: Study; close: () => void }) {
  const { t } = useTranslation('studio')
  const { bpm, tempo, speed, rate, effectiveBpm, pause, numbered, number, chord } = study
  return (
    <Modal title={t('settings')} close={() => close()}>
      <div className="studio-options">
        <div className="row spaced">
          <strong>{t('bpm')}</strong>
          <div className="row">
            <button
              className="icon"
              aria-label={t('slower')}
              disabled={bpm <= 40}
              onClick={() => tempo(bpm - 1)}
            >
              <Minus />
            </button>
            {bpm} BPM
            <button
              className="icon"
              aria-label={t('faster')}
              disabled={bpm >= 200}
              onClick={() => tempo(bpm + 1)}
            >
              <Plus />
            </button>
          </div>
        </div>
        <input
          aria-label={t('tempo')}
          type="range"
          min="40"
          max="200"
          value={bpm}
          onChange={(e) => tempo(+e.target.value)}
        />
        <div className="row studio-presets">
          {[60, 80, 100, 120, 160].map((n) => (
            <button key={n} aria-pressed={bpm === n} onClick={() => tempo(n)}>
              {n}
            </button>
          ))}
        </div>
        <div className="row spaced studio-rate">
          <span>
            {t('actual')}　{bpm} × {speed} = <b>{effectiveBpm}</b>{' '}
            <Term topic="tempo" label="BPM" onOpen={pause} />
          </span>
          <button disabled={speed === 1} onClick={() => rate(1)}>
            {t('reset')}
          </button>
        </div>
        <div className="row spaced">
          <strong>{t('markers')}</strong>
          <NoteLabels numbered={numbered} onChange={number} />
        </div>
        <p>
          <CircleHelp size={16} /> {t('lights')}{' '}
          <Term topic="subdivision" label={t('count')} onOpen={pause} />
          <br />
          {t('top')}{' '}
          <Term topic="degree" label={t('degrees')} onOpen={pause} /> {t('distance')}
          {!chord && t('guided')}
        </p>
        <button className="primary" onClick={() => close()}>
          {t('done')}
        </button>
      </div>
    </Modal>
  )
}
