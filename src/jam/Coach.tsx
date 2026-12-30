import { useTranslation } from 'react-i18next'
import { Volume2 } from 'lucide-react'
import { audio } from '../audio'
import { degrees, names, scales, spell, strings, strum, touchPractice } from '../music'
import { Term } from '../Theory'
import { roles } from './grooves'
import type { JamSession } from './useJamSession'

export function Coach({ session }: { session: JamSession }) {
  const { t } = useTranslation('jam')
  const {
    target,
    focus,
    played,
    onTarget,
    playing,
    canReview,
    selectChord,
    bar,
    chord,
    upcoming,
    next,
    g,
    root,
    following,
    last,
    review,
    chords,
    lesson,
  } = session
  return (
    <div className="jam-coach">
      <div className="jam-response">
        {target && focus && played ? (
          <>
            <b>{onTarget ? t('correctSpot', { beat: target.beat }) : played.name + ' · ' + played.role}</b>
            {onTarget
              ? target.hint
              : target.name === played.name
                ? t('rightNote', { string: target.s + 1, fret: target.f })
                : t('tryNote', { string: target.s + 1, fret: target.f, note: target.name })}
            {!playing && !canReview && onTarget && (
              <button className="text-link" onClick={() => selectChord((bar + 1) % 4)}>
                {t('nextBar')} →
              </button>
            )}
          </>
        ) : target ? (
          <>
            <b className="jam-target">
              {chord.label} · {t('targetBeat', { beat: target.beat, note: target.name })}
            </b>
            {t('position', { string: target.s + 1, fret: target.f })}
            {upcoming &&
              upcoming !== target &&
              ' → ' + t('nextTarget', { chord: next.label, note: upcoming.name })}
          </>
        ) : focus && played ? (
          <>
            <b>
              {played.name} · {t('position', { string: focus.s + 1, fret: focus.f })} ·{' '}
              {t('degree', { degree: degrees[played.distance] })}
            </b>
            {played.role}
            {g.scale === 4 && played.distance === 6
              ? t('upSemitone', { note: spell(root, 7) })
              : played.tone >= 0
                ? t('hold')
                : t('continueTo', { note: chord.tones[0] })}
          </>
        ) : following ? (
          <>
            <b>
              {chord.label} · {chord.tones.join('　')}
            </b>
            {t('litNotes', { root: chord.tones[0], chord: next.label, next: next.tones[0] })}
          </>
        ) : last && review && chords[last.bar % 4].label !== chord.label ? (
          t('hearAgain', {
            chord: chord.label,
            string: last.spot.s + 1,
            fret: last.spot.f,
            note: review.name,
          })
        ) : g.scale === 4 ? (
          t('tryBlues', { flat: spell(root, 6), fifth: spell(root, 7) })
        ) : (
          <>
            <b>
              {chord.label} · {t('play', { note: chord.tones[0] })}
            </b>
            {t('switchTo', { chord: next.label, note: next.tones[0] })}
            {!playing && t('auditionHint')}
          </>
        )}
        {canReview && <a href={`#/courses/${lesson}?quiz=1`}>{t('quiz')} →</a>}
      </div>
      {last && review && (
        <div className="jam-review">
          <b title={t('position', { string: last.spot.s + 1, fret: last.spot.f })}>
            {t('previous', { note: review.name })}
          </b>
          {review.role}
          {!playing && (
            <button
              className="text-link"
              onClick={() => {
                touchPractice()
                audio.stop()
                strum(chords[last.bar % 4].notes, undefined, 1.4, 0.35, 0.026, 'acoustic')
                const { s, f } = last.spot
                audio.note(strings[s] + f, audio.now() + 0.25, 1.3, 0.86, s + 1)
              }}
            >
              <Volume2 size={14} /> {t('listenAgain')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
export function ChordGuide({ session }: { session: JamSession }) {
  const { t } = useTranslation('jam')
  const { chord, target, played, record, playing, captureNote, root, chords, stop, plan, lesson, preset, g } =
    session
  return (
    <div className="jam-detail">
      <div className="row spaced">
        <div className="row jam-tones">
          <strong>{chord.label}</strong>
          {chord.tones.map((name, i) => {
            const goal = target?.name === name
            const spot = goal ? target : landing(chord.notes[i])
            const role = roles[scales[chord.kind].steps[i]]
            return (
              <button
                key={i}
                className={i === played?.tone ? 'selected' : ''}
                data-target={goal ? '' : undefined}
                title={
                  record
                    ? t('previewNote')
                    : name + ' · ' + t('position', { string: spot.s + 1, fret: spot.f })
                }
                onClick={() => {
                  touchPractice()
                  if (!playing) {
                    audio.stop()
                    strum(chord.notes, undefined, 1.2, 0.35, 0.026, 'acoustic')
                  }
                  if (!record) captureNote(spot)
                  audio.note(strings[spot.s] + spot.f, undefined, 1.4, 0.86, spot.s + 1)
                }}
              >
                <b>{name}</b> {t(role)}
              </button>
            )
          })}
        </div>
        {!record && (
          <div className="row">
            <Term
              topic="degree"
              label={t('readDegree', { degree: chord.degree })}
              root={root}
              pitches={chords.map((c) => 48 + root + c.offset)}
              detail={t('degreeDetail', {
                key: names[root],
                chord: chord.label,
                root: chord.tones[0],
                number: degrees[chord.offset],
                degree: chord.degree,
              })}
              onOpen={() => stop(true)}
            />
            <span>·</span>
            <Term
              topic={chord.kind === 10 ? 'seventh' : 'triad'}
              root={chord.key}
              tonic={chord.tones[0]}
              label={t('whatChord', { chord: chord.label })}
              detail={t('chordDetail', {
                chord: chord.label,
                quality: scales[chord.kind].name,
                tones: chord.tones.join(t('listSep')),
              })}
              pitches={chord.notes}
              onOpen={() => stop(true)}
            />
            <span>·</span>
            <Term
              topic="chordTone"
              label={t('targetNote')}
              root={chord.key}
              tonic={chord.tones[0]}
              detail={
                target
                  ? t('targetDetail', {
                      chord: chord.label,
                      tones: chord.tones.join(t('listSep')),
                      hint: target.hint,
                      note: target.name,
                    })
                  : t('thirdDetail', {
                      root: chord.tones[0],
                      chord: chord.label,
                      third: chord.tones[1],
                      steps: scales[chord.kind].steps[1],
                    })
              }
              pitches={
                target
                  ? [chord.notes[0], strings[target.s] + target.f]
                  : [chord.notes[1] + 12, chord.notes[0] + 12]
              }
              onOpen={() => stop(true)}
            />
          </div>
        )}
      </div>
      <p>
        {plan && plan.prompt + ' '}
        {plan && lesson === 23
          ? t('lessonTip')
          : !plan && preset === 0 && root !== 9
            ? t('transposedMinorTip')
            : t(g.tip)}
      </p>
    </div>
  )
}

// Keep the suggested fingering close to the familiar fifth-position box.
function landing(midi: number) {
  const spots = strings.map((base, s) => ({ s, f: (midi - base + 36) % 12 }))
  return spots.reduce((best, p) => (Math.abs(p.f - 6) < Math.abs(best.f - 6) ? p : best), spots[3])
}
