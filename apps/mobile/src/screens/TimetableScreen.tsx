import type { ProgresClient } from '@progres/client'
import { isHistoricalYear, resolveFreshnessTier, staleTimeFor } from '@progres/hooks'
import { DEFAULT_LOCALE, formatWeekday, messages, type Locale } from '@progres/i18n'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { GuideYearScreen, useGuideFrameStyles } from '../components/GuideFrame'
import { SkeletonBlock } from '../components/notices'
import { StateLoading } from '../components/ScreenStates'
import { Text } from '../components/Text'
import { Chip, usePalette } from '../components/ui'
import { ClassSpotlight, SessionRows } from './ScheduleBlocks'
import { timetableModel, type TimetableView } from './timetableModel'
import { useAcademic, useTimetable } from './useAcademic'
import { useScheduleTick } from './useScheduleTick'
import { enrollmentGate } from './yearScope'

export interface AcademicScreenProps {
  readonly client: ProgresClient
  readonly locale?: Locale
}

/** The selected enrollment's timetable, with the next class on the field and two ways to read the week. */
export function TimetableScreen({ client, locale = DEFAULT_LOCALE }: AcademicScreenProps) {
  const guide = useGuideFrameStyles()
  const palette = usePalette()
  const academic = useAcademic(client)
  const week = useTimetable(academic, client)
  const [view, setView] = useState<TimetableView>('day')
  const [picked, setPicked] = useState<number | null>(null)
  const self = messages[locale].timetable
  const yearCode = academic.scope.selected?.yearCode ?? null
  const currentYear = !isHistoricalYear(yearCode, academic.scope.currentYearCode)

  const model = timetableModel({
    query: week.query,
    session: academic.sessionState,
    online: week.online,
    now: Date.now(),
    staleTime: staleTimeFor(resolveFreshnessTier('slow', yearCode, academic.scope.currentYearCode)),
    // A past year is no gate here, as on the web: its rows, or Empty, still show (#57).
    gate: academic.scopeQuery.status === 'success' ? enrollmentGate(academic.scope) : null,
    locale,
    currentYear,
  })
  useScheduleTick(model.showsViewSwitch && currentYear ? 60_000 : null)

  const selectedDay = model.days[picked ?? model.openingDay]
  const leadDay = model.lead?.day ?? null

  return (
    <GuideYearScreen
      locale={locale}
      chrome={model}
      palette={palette}
      onRetry={week.refetch}
      academic={academic}
      lead={
        model.lead !== null ? (
          <ClassSpotlight
            locale={locale}
            row={model.lead}
            {...(leadDay === null || leadDay === model.today
              ? {}
              : { day: formatWeekday(locale, leadDay) })}
          />
        ) : model.kind === 'loading' ? (
          <SkeletonBlock height={92} width="80%" />
        ) : currentYear && model.showsViewSwitch ? (
          <Text style={guide.display}>{self.weekFinished}</Text>
        ) : null
      }
    >
      {model.kind === 'loading' ? (
        <View style={guide.sheet}>
          <StateLoading locale={locale} rows={7} />
        </View>
      ) : null}

      {model.showsViewSwitch ? (
        <View accessibilityRole="tablist" style={guide.meta}>
          <Chip
            label={model.dayLabel}
            selected={view === 'day'}
            palette={palette}
            onPress={() => setView('day')}
          />
          <Chip
            label={model.listLabel}
            selected={view === 'list'}
            palette={palette}
            onPress={() => setView('list')}
          />
        </View>
      ) : null}

      {model.showsViewSwitch && view === 'day' && selectedDay !== undefined ? (
        <View style={guide.section}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            accessibilityRole="tablist"
            accessibilityLabel={self.days}
            contentContainerStyle={guide.dayTabs}
          >
            {model.days.map((day) => (
              <Chip
                key={day.day}
                label={formatWeekday(locale, day.day, 'short').replace(/\.$/u, '')}
                accessibilityLabel={day.label}
                selected={day.day === selectedDay.day}
                palette={palette}
                onPress={() => setPicked(day.day)}
              />
            ))}
          </ScrollView>
          <View style={[guide.sheet, guide.section]}>
            <Text style={guide.sectionTitle}>{selectedDay.label}</Text>
            {selectedDay.noSession === null ? (
              <SessionRows rows={selectedDay.rows} locale={locale} />
            ) : (
              <Text style={guide.muted}>{selectedDay.noSession}</Text>
            )}
          </View>
        </View>
      ) : null}

      {model.showsViewSwitch && view === 'list' ? (
        <View style={guide.sheet}>
          <SessionRows rows={model.list} locale={locale} />
        </View>
      ) : null}
    </GuideYearScreen>
  )
}
