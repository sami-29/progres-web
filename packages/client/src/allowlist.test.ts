import { describe, expect, it } from 'vitest'
import {
  ALLOWED_ROUTES,
  UPSTREAM_HOST,
  UPSTREAM_ORIGIN,
  matchAllowedRoute,
} from '@progres/client'

describe('generated proxy allowlist', () => {
  it('names exactly the one upstream host (ADR 0007)', () => {
    expect(UPSTREAM_ORIGIN).toBe('https://progres.mesrs.dz')
    expect(UPSTREAM_HOST).toBe('progres.mesrs.dz')
  })

  it('never names the quittance host or its legacy path', () => {
    const serialised = JSON.stringify(
      ALLOWED_ROUTES.map((route) => ({ template: route.template, pattern: route.pattern.source })),
    )
    expect(serialised).not.toContain('quittance')
    expect(serialised).not.toContain('/qitus')
  })

  it('carries an evidence level on every route', () => {
    const evidence = new Set(['verified', 'inferred', 'unverified'])
    expect(ALLOWED_ROUTES.length).toBeGreaterThan(0)
    for (const route of ALLOWED_ROUTES) {
      expect(evidence.has(route.evidence)).toBe(true)
      expect(route.operationId).not.toBe('')
    }
  })

  it('allows the login path with its trailing slash only', () => {
    expect(matchAllowedRoute('POST', '/api/authentication/v1/')?.operationId).toBe('login')
    expect(matchAllowedRoute('POST', '/api/authentication/v1')).toBeNull()
  })

  it('allows the captured quitus path', () => {
    expect(
      matchAllowedRoute('GET', '/api/infos/bac/3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a/quitus')
        ?.operationId,
    ).toBe('getDischarge')
  })

  it('does not allow a path outside the contract', () => {
    expect(
      matchAllowedRoute('GET', '/api/infos/bac/3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a/unknown'),
    ).toBeNull()
    expect(matchAllowedRoute('GET', '/api/{uuid}/qitus')).toBeNull()
  })

  it('does not allow a method the contract does not declare for the path', () => {
    expect(matchAllowedRoute('GET', '/api/authentication/v1/')).toBeNull()
  })

  it('matches one path segment per parameter, not several', () => {
    const uuid = '3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a'
    expect(matchAllowedRoute('GET', `/api/infos/bac/${uuid}/individu`)?.operationId).toBe(
      'getStudent',
    )
    expect(matchAllowedRoute('GET', `/api/infos/bac/${uuid}/two/individu`)).toBeNull()
  })

  it('allows both appeal writes with a URL-encoded motive segment', () => {
    const exam = '/api/infos/noteExamens/dia/1/2/recours/Absence%20de%20la%20note%20de%20l%27examen'
    const assessment = '/api/infos/noteCC/dia/1/2/recours/erreur%20de%20notation'
    expect(matchAllowedRoute('POST', exam)?.operationId).toBe('appealExamGrade')
    expect(matchAllowedRoute('POST', assessment)?.operationId).toBe('appealAssessmentGrade')
  })

  it('does not allow the excluded residence renewal or push registration', () => {
    const operationIds = ALLOWED_ROUTES.map((route) => route.operationId)
    expect(operationIds).not.toContain('renewAccommodationRequest')
    expect(operationIds).not.toContain('registerPushToken')
    expect(
      matchAllowedRoute(
        'POST',
        '/api/infos/demanderRenouvellementHebregement/3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a/12',
      ),
    ).toBeNull()
    expect(matchAllowedRoute('POST', '/api/infos/notification-token')).toBeNull()
  })

  it('marks login and the status check as one shared rate-limit bucket', () => {
    const limited = ALLOWED_ROUTES.filter((route) => route.rateLimit === 'login')
    expect(limited.map((route) => route.operationId).sort()).toEqual(['getMfaStatus', 'login'])
  })
})

describe('generated parameter segments', () => {
  const UUID = '3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a'

  it('accepts only a uuid where the contract declares one', () => {
    expect(matchAllowedRoute('GET', `/api/infos/bac/${UUID}/individu`)).not.toBeNull()

    for (const rejected of [
      '.',
      '..',
      'abc',
      '3f0c8f0e9b2a4c1d8f7e2b6a5d4c3b1a',
      `${UUID}-x`,
      '{uuid}',
      'a%2Fb',
      '%2E%2E',
    ]) {
      expect(matchAllowedRoute('GET', `/api/infos/bac/${rejected}/individu`), rejected).toBeNull()
    }
  })

  it('accepts only an integer where the contract declares one', () => {
    expect(matchAllowedRoute('GET', '/api/infos/dia/42/groups')).not.toBeNull()

    for (const rejected of ['42a', '-42', '4.2', '.', '..', '{diaId}', 'a%2Fb']) {
      expect(matchAllowedRoute('GET', `/api/infos/dia/${rejected}/groups`), rejected).toBeNull()
    }
  })

  it('refuses an encoded separator in a free-text segment', () => {
    expect(matchAllowedRoute('POST', '/api/infos/noteExamens/dia/1/2/recours/a%2Fb')).toBeNull()
    expect(matchAllowedRoute('POST', '/api/infos/noteExamens/dia/1/2/recours/a%5Cb')).toBeNull()
  })

  it('types every parameter segment instead of matching anything', () => {
    for (const route of ALLOWED_ROUTES) {
      expect(route.pattern.source, route.template).not.toContain('[^/]+')
    }
  })

  it('takes each operation’s authentication from the contract security', () => {
    expect(matchAllowedRoute('POST', '/api/authentication/v1/')?.authenticated).toBe(false)
    expect(
      matchAllowedRoute('POST', '/api/authentication/v1/mfa/isMfaEnabled')?.authenticated,
    ).toBe(false)
    expect(matchAllowedRoute('GET', '/api/infos/configuration')?.authenticated).toBe(false)
    expect(matchAllowedRoute('GET', `/api/infos/bac/${UUID}/dias`)?.authenticated).toBe(true)
  })
})
