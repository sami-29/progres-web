/** @vitest-environment happy-dom */
import { cleanup, render, within } from '@testing-library/preact'
import { LOCALES } from '@progres/i18n'
import { afterEach, describe, expect, it } from 'vitest'
import { messages } from '../copy'
import { DESTINATIONS, destinationOf } from '../navigation'
import { href } from '../routes'
import { SERVICE_GROUPS, ServiceGroups } from './ServiceGroups'

afterEach(cleanup)

describe('the service rows Accueil lists', () => {
  it('list every screen with no tab of its own, and none that has one', () => {
    const listed = SERVICE_GROUPS.flatMap((group) => group.rows.map((row) => row.screen))
    expect(listed).toEqual([
      'examSchedule',
      'transcript',
      'situation',
      'discharge',
      'enrollments',
      'transport',
      'accommodation',
      'profile',
    ])
    for (const screen of listed) {
      // Every row sits under Accueil, so its tab is the Accueil tab and the row is not a tab.
      expect(destinationOf(screen), screen).toBe('home')
    }
    for (const destination of DESTINATIONS.filter((name) => name !== 'home')) {
      expect(listed as readonly string[]).not.toContain(destination)
    }
  })

  it.each(LOCALES)('open each screen by its own title at its own %s address', (locale) => {
    const copy = messages[locale]
    const { container } = render(<ServiceGroups locale={locale} groups={SERVICE_GROUPS} heading="h2" />)
    const links = [...container.querySelectorAll('a')].map((link) => [
      link.textContent?.trim(),
      link.getAttribute('href'),
    ])
    expect(links).toEqual([
      [copy.examSchedule.title, href(locale, 'examSchedule')],
      [copy.releve.title, href(locale, 'transcript')],
      [copy.situation.title, href(locale, 'situation')],
      [copy.discharge.title, href(locale, 'discharge')],
      [copy.enrollments.title, href(locale, 'enrollments')],
      [copy.transport.title, href(locale, 'transport')],
      [copy.hebergement.title, href(locale, 'accommodation')],
      [copy.profil.title, href(locale, 'profile')],
    ])
  })

  it('puts a heading over each group of several rows and none over a single row', () => {
    const copy = messages.fr
    const { container } = render(<ServiceGroups locale="fr" groups={SERVICE_GROUPS} heading="h2" />)
    expect([...container.querySelectorAll('h2')].map((heading) => heading.textContent)).toEqual([
      copy.accueil.groups.studies,
      copy.accueil.groups.administration,
      copy.accueil.groups.services,
    ])
    // The account row is a group of one: named by its own title, not by a heading.
    const account = within(container as HTMLElement).getByRole('region', { name: copy.profil.title })
    expect(account.querySelector('h2')).toBeNull()
    expect(account.querySelectorAll('a')).toHaveLength(1)
  })

  it('uses neutral headings for mixed services in any group order', () => {
    const { container } = render(
      <ServiceGroups locale="fr" groups={[...SERVICE_GROUPS].reverse()} heading="h2" />,
    )
    const headings = [...container.querySelectorAll('h2')]
    expect(headings.map((heading) => heading.getAttribute('data-tone'))).toEqual([
      'neutral',
      'neutral',
      'neutral',
    ])
  })
})
