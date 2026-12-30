import { examCountdown } from '@progres/hooks/schedule'
import { pluralForm, type Locale } from '@progres/i18n'
import { useEffect, useRef, useState } from 'preact/hooks'
import { messages } from '../copy'

/** The time left as the comp shows it: days when there are any, then hours and minutes. */
export function ExamCountdown({ locale, at, now }: {
  readonly locale: Locale
  readonly at: number
  readonly now: number
}) {
  const copy = messages[locale].accueil.schedule
  const { days, hours, minutes } = examCountdown(at, now)
  const units: readonly (readonly [number, string])[] = [
    ...(days > 0 ? [[days, pluralForm(locale, days, copy, 'days')] as const] : []),
    [hours, copy.hours],
    [minutes, copy.minutes],
  ]
  return (
    <div class="countdown">
      {/* One lockup, "Prochain examen dans 5 jours 2 h": the block's name reads into its figures. */}
      <span class="countdown-lead">
        {copy.nextExam} {copy.startsIn.toLocaleLowerCase(locale)}
      </span>
      <div class="countdown-units">
        {units.map(([value, label]) => (
          <div key={label}>
            <bdi dir="ltr">{value}</bdi>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * The countdown with its own one-second clock, so only it redraws while it runs, never the
 * schedule around it. It tells the screen once, when the exam starts, so the screen can move on to
 * the next one.
 */
export function LiveExamCountdown(props: {
  readonly locale: Locale
  readonly at: number
  readonly clock: () => number
  readonly onStarted: () => void
}) {
  const [now, setNow] = useState(props.clock)
  const latest = useRef(props)
  latest.current = props
  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = latest.current.clock()
      setNow(next)
      if (next >= latest.current.at) latest.current.onStarted()
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])
  return <ExamCountdown locale={props.locale} at={props.at} now={now} />
}
