import type { Locale } from '@progres/i18n'
import { useEffect } from 'preact/hooks'
import { bootScreen, type BootInput } from '../session/boot'
import { messages } from '../copy'
import type { CguClient } from './CguGate'
import { ScreenLoading } from './ScreenStates'

export interface CguPageProps extends BootInput<CguClient> {
  readonly locale: Locale
  /** The shell the student enters once the terms are accepted. */
  readonly next: string
  readonly signIn?: string
}

/**
 * The standalone CGU page: the boot module restores the session and runs the gate in the auth
 * card; an accepted account (already, or after the write) goes on to the shell.
 */
export function CguPage(props: CguPageProps) {
  return bootScreen<CguClient>(props, { cardTitle: messages[props.locale].cgu.title }, () => <Enter {...props} />)
}

function Enter({ locale, next, onLeave }: CguPageProps) {
  useEffect(() => {
    if (onLeave !== undefined) onLeave(next)
    else window.location.assign(next)
  }, [])
  return <ScreenLoading locale={locale} cardTitle={messages[locale].cgu.title} />
}
