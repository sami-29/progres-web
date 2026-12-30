import { resolveFreshnessTier, staleTimeFor } from '@progres/hooks'
import { DEFAULT_LOCALE, messages } from '@progres/i18n'
import { useState } from 'react'
import { View } from 'react-native'
import { GuideYearScreen, useGuideFrameStyles } from '../components/GuideFrame'
import { SkeletonBlock } from '../components/notices'
import { StateLoading } from '../components/ScreenStates'
import { Text } from '../components/Text'
import { usePalette } from '../components/ui'
import { examScheduleModel } from './examScheduleModel'
import { ExamRows, ExamSpotlight } from './ScheduleBlocks'
import { useAcademic, useExamSchedule } from './useAcademic'
import { useScheduleTick } from './useScheduleTick'
import { enrollmentGate } from './yearScope'
import type { AcademicScreenProps } from './TimetableScreen'

/** The next sitting on the field, then every published exam grouped by date and period. */
export function ExamScheduleScreen({ client, locale = DEFAULT_LOCALE }: AcademicScreenProps) {
  const guide = useGuideFrameStyles()
  const palette = usePalette()
  const academic = useAcademic(client)
  const exams = useExamSchedule(academic, client)
  const now = Date.now()

  const model = examScheduleModel({
    query: exams.query,
    session: academic.sessionState,
    online: exams.online,
    now,
    staleTime: staleTimeFor(
      resolveFreshnessTier(
        'slow',
        academic.scope.selected?.yearCode ?? null,
        academic.scope.currentYearCode,
      ),
    ),
    // A past year is no gate here, as on the web: its rows, or Empty, still show (#57).
    gate: academic.scopeQuery.status === 'success' ? enrollmentGate(academic.scope) : null,
    locale,
  })
  // The countdown ticks inside ExamSpotlight; the rest of the screen only moves on by the minute.
  useScheduleTick(model.lead?.countdownAt != null ? 60_000 : null)
  const [, setStarted] = useState(0)

  return (
    <GuideYearScreen
      locale={locale}
      chrome={model}
      palette={palette}
      onRetry={exams.refetch}
      academic={academic}
      lead={
        model.lead !== null ? (
          <ExamSpotlight
            locale={locale}
            lead={model.lead}
            clock={Date.now}
            onStarted={() => setStarted((count) => count + 1)}
            onField
          />
        ) : model.kind === 'loading' ? (
          <SkeletonBlock height={92} width="80%" />
        ) : model.days.length > 0 || model.kind === 'empty' ? (
          <Text style={guide.display}>{messages[locale].examSchedule.noUpcoming}</Text>
        ) : null
      }
    >
      {model.kind === 'loading' ? (
        <View style={guide.sheet}>
          <StateLoading locale={locale} rows={4} />
        </View>
      ) : null}

      {model.days.map((day) => (
        <View key={day.label} style={[guide.sheet, guide.section]}>
          <Text style={guide.sectionTitle}>{day.label}</Text>
          {day.periods.map((period) => (
            <View key={period.label} style={guide.section}>
              <Text style={guide.label}>{period.label}</Text>
              <ExamRows locale={locale} rows={period.entries} />
            </View>
          ))}
        </View>
      ))}
    </GuideYearScreen>
  )
}
