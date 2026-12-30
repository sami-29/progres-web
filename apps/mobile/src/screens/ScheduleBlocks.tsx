import { examCountdown, formatSpan, sessionProgress } from '@progres/hooks/schedule'
import { messages, pluralForm, type Locale } from '@progres/i18n'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { GuideCapsule, GuideFigure, useGuideFrameStyles } from '../components/GuideFrame'
import { Text } from '../components/Text'
import { List, ltrIsolate } from '../components/ui'
import { radius, space, themedStyles, type } from '../theme'
import { AverageBlock } from '../components/GradeBlocks'
import { ModuleDot } from '../components/ModuleDot'
import type { ExamLead, ExamRow } from './examScheduleModel'
import { markOf } from './mark'
import type { TimetableRow } from './timetableModel'

export function ClassSpotlight({
  locale,
  row,
  day,
  now,
}: {
  readonly locale: Locale
  readonly row: TimetableRow
  readonly day?: string
  readonly now?: number
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const copy = messages[locale]
  const { status, room, period, startsAt, endsAt } = row
  if (status === null) return null
  const label = copy.timetable[status]
  const units = copy.accueil.schedule
  const progress = now === undefined ? null : sessionProgress({ startsAt, endsAt }, status, now)
  return (
    <View style={guide.section}>
      <Text style={guide.display}>{row.module ?? label}</Text>
      <View style={guide.meta}>
        {row.module === null ? null : (
          <GuideCapsule tone={status === 'now' ? 'now' : 'surface'}>{label}</GuideCapsule>
        )}
        {day === undefined ? null : <Text style={guide.fieldText}>{day}</Text>}
        {row.time === null ? null : (
          <GuideFigure locale={locale} style={guide.fieldText}>
            {row.time}
          </GuideFigure>
        )}
        {room === null ? null : <GuideCapsule tone="room">{room}</GuideCapsule>}
        {period === null ? null : <GuideCapsule tone="kind">{period}</GuideCapsule>}
      </View>
      {progress?.kind === 'running' ? (
        <>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${100 * progress.share}%` }]} />
          </View>
          <Text style={guide.fieldText}>
            {units.remaining} {formatSpan(progress.minutesLeft, units)}
          </Text>
        </>
      ) : null}
      {progress?.kind === 'until' ? (
        <Text style={guide.fieldText}>
          {units.startsIn} {formatSpan(progress.minutes, units)}
        </Text>
      ) : null}
    </View>
  )
}

export function SessionRows({
  rows,
  locale,
}: {
  readonly rows: readonly (TimetableRow & { readonly day?: string })[]
  readonly locale: Locale
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const copy = messages[locale].timetable
  return (
    <List>
      {rows.map((row, index) => (
        <Fragment key={row.key}>
          {index > 0 && row.status === null && rows[index - 1]?.status === null ? (
            <View style={guide.rule} />
          ) : null}
          <View
            style={[
              guide.row,
              row.status === 'now' && guide.rowNow,
              row.status === 'next' && guide.rowNext,
            ]}
          >
            {row.startsAt === null ? null : (
              <View>
                <GuideFigure locale={locale} style={guide.time}>
                  {row.startsAt}
                </GuideFigure>
                {row.endsAt === null ? null : (
                  <GuideFigure locale={locale} style={guide.muted}>{`–${row.endsAt}`}</GuideFigure>
                )}
              </View>
            )}
            <View style={guide.rowDetail}>
              {row.day === undefined ? null : <Text style={guide.muted}>{row.day}</Text>}
              {row.module === null ? null : (
                <View style={styles.named}>
                  <ModuleDot hue={row.hue} />
                  <Text style={[guide.rowModule, styles.name]}>{row.module}</Text>
                </View>
              )}
              {row.status === null ? null : <Text style={guide.label}>{copy[row.status]}</Text>}
              {row.period === null ? null : <Text style={guide.muted}>{row.period}</Text>}
              {row.startsAt === null && row.module === null ? (
                <Text style={guide.muted}>{copy.noSession}</Text>
              ) : null}
            </View>
            {row.room === null ? null : (
              <View style={guide.rowRoom}>
                <GuideCapsule tone="room" label={row.roomLabel} testID="session-room">
                  {row.room}
                </GuideCapsule>
              </View>
            )}
          </View>
        </Fragment>
      ))}
    </List>
  )
}

export function ExamSpotlight({
  locale,
  lead,
  clock,
  onStarted,
  onField = false,
}: {
  readonly locale: Locale
  readonly lead: ExamLead
  readonly clock: () => number
  readonly onStarted: () => void
  readonly onField?: boolean
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const copy = messages[locale].accueil.schedule
  return (
    <View style={onField ? guide.section : styles.exam}>
      <Text style={onField ? guide.display : styles.examTitle}>{lead.module}</Text>
      <View style={guide.meta}>
        <Text style={onField ? guide.fieldText : styles.examDetail}>
          {lead.date}
          {lead.time === null ? '' : ` ${ltrIsolate(lead.time)}`}
        </Text>
        {lead.room === null ? null : <GuideCapsule tone="room">{lead.room}</GuideCapsule>}
      </View>
      {lead.countdownAt === null ? null : (
        <View style={onField ? styles.exam : guide.section}>
          <Text style={styles.examDetail}>
            {copy.nextExam} {copy.startsIn.toLocaleLowerCase(locale)}
          </Text>
          <LiveCountdown locale={locale} at={lead.countdownAt} clock={clock} onStarted={onStarted} />
        </View>
      )}
    </View>
  )
}

/**
 * The countdown with its own one-second clock, so only it redraws while it runs, never the screen
 * around it. It tells the screen once, when the exam starts, so the screen can move on to the next
 * one.
 */
function LiveCountdown(props: {
  readonly locale: Locale
  readonly at: number
  readonly clock: () => number
  readonly onStarted: () => void
}) {
  const [now, setNow] = useState(props.clock)
  const latest = useRef(props)
  latest.current = props
  const { at } = props
  useEffect(() => {
    const timer = setInterval(() => {
      const next = latest.current.clock()
      setNow(next)
      if (next >= at) {
        clearInterval(timer)
        latest.current.onStarted()
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [at])
  return <Countdown locale={props.locale} at={at} now={now} />
}

function Countdown({
  locale,
  at,
  now,
}: {
  readonly locale: Locale
  readonly at: number
  readonly now: number
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const copy = messages[locale].accueil.schedule
  const { days, hours, minutes } = examCountdown(at, now)
  const units = [
    ...(days > 0 ? [[days, pluralForm(locale, days, copy, 'days')] as const] : []),
    [hours, copy.hours],
    [minutes, copy.minutes],
  ] as const
  return (
    <View style={styles.countdownUnits}>
      {units.map(([value, unit]) => (
        <View key={unit} style={styles.countdownUnit}>
          <GuideFigure locale={locale} style={styles.countdownFigure}>
            {String(value)}
          </GuideFigure>
          <Text style={[guide.label, guide.brightInk]}>{unit}</Text>
        </View>
      ))}
    </View>
  )
}

export function ExamRows({
  locale,
  rows,
}: {
  readonly locale: Locale
  readonly rows: readonly ExamRow[]
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  return (
    <List>
      <View style={guide.section}>
        {rows.map((entry) => (
          <View key={entry.key} style={[guide.row, styles.examRow]}>
            {entry.time === null ? null : (
              <GuideFigure locale={locale} style={[guide.time, guide.brightInk]}>
                {entry.time}
              </GuideFigure>
            )}
            <View style={guide.rowDetail}>
              {entry.module === null ? null : (
                <View style={styles.named}>
                  <ModuleDot hue={entry.hue} ringed />
                  <Text style={[guide.rowModule, guide.brightInk, styles.name]}>{entry.module}</Text>
                </View>
              )}
              {entry.duration === null ? null : (
                <Text style={[guide.muted, guide.brightInk]}>{entry.duration}</Text>
              )}
            </View>
            {entry.room === null ? null : (
              <View style={guide.rowRoom}>
                <GuideCapsule tone="room">{entry.room}</GuideCapsule>
              </View>
            )}
          </View>
        ))}
      </View>
    </List>
  )
}

export function SemesterAverage({
  locale,
  average,
  period,
  openNotes,
}: {
  readonly locale: Locale
  readonly average: number
  readonly period: string | null
  readonly openNotes: () => void
}) {
  const guide = useGuideFrameStyles()
  const styles = useStyles()
  const copy = messages[locale]
  return (
    <AverageBlock
      locale={locale}
      title={copy.accueil.schedule.average}
      period={period}
      mark={markOf(locale, average)}
    >
      <Pressable accessibilityRole="button" onPress={openNotes} style={styles.notes}>
        <Text style={guide.label}>{copy.destinations.notes}</Text>
      </Pressable>
    </AverageBlock>
  )
}

const useStyles = themedStyles((colours) => ({
  named: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  name: { flexShrink: 1 },
  exam: {
    backgroundColor: colours.coral,
    borderRadius: radius.blockPhone,
    borderBottomStartRadius: radius.tuck,
    gap: space.xs,
    padding: space.lg,
  },
  examTitle: { ...type.title, color: colours['on-bright'] },
  examDetail: { ...type.label, color: colours['on-bright'], flexShrink: 1 },
  examRow: {
    backgroundColor: colours.coral,
    borderRadius: radius.blockPhone,
    borderBottomStartRadius: radius.tuck,
    paddingHorizontal: space.sm,
    paddingVertical: space.sm,
  },
  countdownUnits: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  countdownUnit: { alignItems: 'baseline', flexDirection: 'row', gap: 4 },
  countdownFigure: {
    ...type.countdown,
    color: colours['on-bright'],
    fontVariant: ['tabular-nums'],
  },
  notes: {
    backgroundColor: colours.surface,
    borderRadius: radius.capsule,
    justifyContent: 'center',
    minHeight: space.tap,
    paddingHorizontal: space.md,
  },
  progressTrack: {
    backgroundColor: colours.surface,
    borderRadius: radius.capsule,
    height: space.xs,
    overflow: 'hidden',
  },
  progressFill: { backgroundColor: colours.action, borderRadius: radius.capsule, height: '100%' },
}))
