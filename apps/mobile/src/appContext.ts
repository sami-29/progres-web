import type { ProgresClient } from '@progres/client'
import type { KeyValueStore } from '@progres/hooks'
import type { createQueryClient } from '@progres/hooks'
import { createContext, useContext } from 'react'
import type { MobileShell, ShellStatus } from './cache/mobileShell'
import type { MobileYearSelection } from './cache/yearSelection'
import type { LanguageSwitch } from './i18n/locale'
import type { MobileRoute } from './navigation'

/** What every screen may use: the one client, cache, shell, store, year selection and language. */
export interface AppServices {
  readonly client: ProgresClient
  readonly queryClient: ReturnType<typeof createQueryClient>
  readonly shell: MobileShell
  readonly store: KeyValueStore
  readonly yearSelection: MobileYearSelection
  readonly language: LanguageSwitch
  readonly status: ShellStatus
}

export const AppServicesContext = createContext<AppServices | null>(null)

export function useAppServices(): AppServices {
  const services = useContext(AppServicesContext)
  if (services === null) throw new Error('useAppServices outside the mobile shell')
  return services
}

/** Whether something above the screens, the Saved copy banner, already covers the status bar. */
export const StatusBarCovered = createContext(false)

/** The one shared reactive year selection of the app shell. */
export function useYearSelection(): MobileYearSelection {
  return useAppServices().yearSelection
}

/**
 * The one navigation seam a screen uses. A route that has not shipped is not offered as an
 * action, so this is only called with a built route; the default is for a component rendered
 * in isolation (a test or the splash).
 */
export interface MobileNavigation {
  open(route: MobileRoute): void
}

export const NavigationContext = createContext<MobileNavigation>({ open: () => undefined })

export function useMobileNavigation(): MobileNavigation {
  return useContext(NavigationContext)
}
