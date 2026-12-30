import { asStudentUuid } from '@progres/client'
import {
  CACHE_STORAGE_KEY,
  createQueryClient,
  createStudentKeys,
  type KeyValueStore,
} from '@progres/hooks'
import { messages } from '@progres/i18n'
import { describe, expect, it, vi } from 'vitest'
import { startMobileCache, type MobileCache, type MobileCacheOptions } from '../cache/mobileCache'
import { createMobileShell } from '../cache/mobileShell'
import { savedCopyUpdatedAt } from '../cache/savedCopy'
import {
  NOW,
  PHOTO,
  UUID,
  current,
  identity,
  memoryStore,
  previous,
  student,
} from '../test/fixtures'
import {
  createLanguageSwitch,
  createLocalePreference,
} from '../i18n/locale'
import { createProfileController, type ProfileClient } from './profile'

const keys = createStudentKeys(UUID)

/** The three reads Profil makes, recording each so a Saved copy can prove it made none. */
const profileClient = (overrides: Partial<ProfileClient> = {}) => {
  const calls: string[] = []
  const client: ProfileClient = {
    getStudent: async () => {
      calls.push('getStudent')
      return student
    },
    getStudentPhoto: async () => {
      calls.push('getStudentPhoto')
      return PHOTO
    },
    getEnrollments: async () => {
      calls.push('getEnrollments')
      return [previous, current]
    },
    ...overrides,
  }
  return { client, calls }
}

const language = (store: KeyValueStore = memoryStore()) =>
  createLanguageSwitch({ preference: createLocalePreference(store) })

const live = (options: {
  client?: ProfileClient
  queryClient?: ReturnType<typeof createQueryClient>
  signOut?: () => Promise<void>
}) => {
  const fake = options.client === undefined ? profileClient() : { client: options.client, calls: [] }
  return createProfileController({
    client: fake.client,
    uuid: UUID,
    session: 'live',
    queryClient: options.queryClient ?? createQueryClient(),
    language: language(),
    signOut: options.signOut ?? (async () => undefined),
    now: () => NOW,
  })
}

describe('Profil identity', () => {
  it('shows the name, the photo and the newest enrollment’s establishment', async () => {
    const controller = live({})

    await controller.load()

    const model = controller.model()
    expect(model.state).toBe('ready')
    expect(model.title).toBe(messages.fr.profil.title)
    expect(model.name).toBe('BEN ALI AMINA')
    expect(model.photo).toBe(PHOTO)
    // The fallback is always computed; it is only painted when the photo is missing.
    expect(model.initials).toBe('BA')
    expect(model.showInitials).toBe(false)
    expect(model.establishment).toBe('Université d’Alger')
    expect(model.languages.map((entry) => entry.value)).toEqual(['ar', 'fr', 'en'])
  })

  it('shows the initials instead of an absent photo', async () => {
    const controller = live({
      client: profileClient({ getStudentPhoto: async () => null }).client,
    })

    await controller.load()

    const model = controller.model()
    expect(model.photo).toBeNull()
    expect(model.initials).toBe('BA')
    expect(model.showInitials).toBe(true)
    expect(model.labels.noPhoto).toBe(messages.fr.profil.noPhoto)
  })

  it('holds only the two-factor entry point, which #46 has not shipped yet', async () => {
    const controller = live({})
    await controller.load()

    const model = controller.model()
    expect(model.twoFactor.label).toBe(messages.fr.profil.twoFactor)
    expect(model.twoFactor.available).toBe(false)
  })

  it('says whether two-factor is on, as the web does', async () => {
    const asked: string[] = []
    const on = createProfileController({
      client: profileClient({
        getMfaStatus: async (username: string) => {
          asked.push(username)
          return true
        },
      }).client,
      uuid: UUID,
      username: 'Amina',
      session: 'live',
      queryClient: createQueryClient(),
      language: language(),
      signOut: async () => undefined,
      now: () => NOW,
    })
    await on.load()

    expect(asked).toEqual(['Amina'])
    expect(on.model().twoFactor.status).toBe('Activée')
  })

  it('says two-factor is off, and says nothing when MESRS does not answer', async () => {
    const controllerWith = (getMfaStatus: (username: string) => Promise<boolean>) =>
      createProfileController({
        client: profileClient({ getMfaStatus }).client,
        uuid: UUID,
        username: 'Amina',
        session: 'live',
        queryClient: createQueryClient(),
        language: language(),
        signOut: async () => undefined,
        now: () => NOW,
      })
    const off = controllerWith(async () => false)
    await off.load()
    expect(off.model().twoFactor.status).toBe('Désactivée')

    const silent = controllerWith(async () => {
      throw new Error('mfa is down')
    })
    await silent.load()
    expect(silent.model().state).toBe('ready')
    expect(silent.model().twoFactor.status).toBeNull()
  })

  it('names an empty profile and an absent establishment', async () => {
    const controller = live({
      client: profileClient({
        getStudent: async () => ({
          ...student,
          name: { fr: null, ar: null },
          firstName: { fr: null, ar: null },
        }),
        getEnrollments: async () => [],
      }).client,
    })

    await controller.load()

    const model = controller.model()
    expect(model.state).toBe('empty')
    expect(model.name).toBeNull()
    expect(model.labels.noName).toBe(messages.fr.profil.noName)
    expect(model.establishment).toBeNull()
    expect(model.labels.noEstablishment).toBe(messages.fr.profil.noEstablishment)
  })

  it('keeps cached data with its date when offline', async () => {
    const queryClient = createQueryClient()
    const controller = live({ queryClient })
    await controller.load()

    const offline = createProfileController({
      client: profileClient().client,
      uuid: UUID,
      session: 'live',
      queryClient,
      language: language(),
      signOut: async () => undefined,
      now: () => NOW,
      online: false,
    })
    await offline.load()

    expect(offline.model().state).toBe('cached')
    expect(offline.model().banner?.startsWith('Hors ligne')).toBe(true)
  })

  it('names the cause and offers Réessayer when nothing is cached', async () => {
    const controller = live({
      client: profileClient({
        getStudent: async () => {
          throw new Error('network down')
        },
      }).client,
    })

    await controller.load()

    expect(controller.model().state).toBe('error')
    expect(controller.model().error).toBe(messages.fr.profil.errorDetail)
    expect(controller.model().retry).toBe(messages.fr.state.retry)
  })
})

describe('Profil language switch', () => {
  it('applies Arabic at once, including the direction, and stores the choice', async () => {
    const store = memoryStore()
    const switchable = language(store)
    const institution = { fr: 'Université d’Alger', ar: 'جامعة الجزائر' }
    const controller = createProfileController({
      client: profileClient({ getEnrollments: async () => [{ ...current, institution }] }).client,
      uuid: UUID,
      session: 'live',
      queryClient: createQueryClient(),
      language: switchable,
      signOut: async () => undefined,
      now: () => NOW,
    })
    await controller.load()

    controller.changeLanguage('ar')

    const model = controller.model()
    expect(model.locale).toBe('ar')
    expect(model.dir).toBe('rtl')
    expect(model.title).toBe(messages.ar.profil.title)
    expect(model.establishment).toBe('جامعة الجزائر')
    expect(model.labels.signOut).toBe(messages.ar.profil.signOut)
    expect(model.languages.find((entry) => entry.value === 'ar')?.label).toBe(
      messages.ar.languages.ar,
    )
    expect(switchable.state()).toEqual({ locale: 'ar', dir: 'rtl' })
    await vi.waitFor(() => expect(store.entries.get('progres-locale')).toBe('ar'))
  })

  it('returns to French and left to right at once', async () => {
    const controller = live({})
    await controller.load()

    controller.changeLanguage('ar')
    controller.changeLanguage('fr')

    expect(controller.model()).toMatchObject({ locale: 'fr', dir: 'ltr' })
  })
})

describe('Profil sign-out confirmation', () => {
  it('appears only after asking, and cancelling keeps the session', async () => {
    const signOut = vi.fn(async () => undefined)
    const controller = live({ signOut })
    await controller.load()

    expect(controller.model().confirming).toBe(false)
    controller.askSignOut()
    expect(controller.model().confirming).toBe(true)
    expect(controller.model().labels.signOutQuestion).toBe(messages.fr.profil.signOutQuestion)

    controller.cancelSignOut()
    expect(controller.model().confirming).toBe(false)
    expect(signOut).not.toHaveBeenCalled()
  })

  it('signs out once, through the shell, and leaves no Saved copy behind', async () => {
    const store = phoneStore()
    const queryClient = createQueryClient()
    const client = fakeSessionClient(identity())
    const caches: MobileCache[] = []
    const shell = createMobileShell({
      client,
      store,
      queryClient,
      onStatus: () => undefined,
      startCache: async (options: MobileCacheOptions) => {
        const cache = await startMobileCache(options)
        caches.push(cache)
        return cache
      },
    })
    await shell.boot()
    expect(shell.status()).toBe('signedIn')
    queryClient.setQueryData(keys.profile(), student)
    queryClient.setQueryData(keys.enrollments(), [current])
    await caches[0]?.save()
    expect(store.read(CACHE_STORAGE_KEY)).not.toBeNull()

    // Exactly the wiring the Profil screen gets: the shell's deliberate logout, never
    // `endSession()` alone, because only `logout()` also wipes the Saved copy (#48).
    const signOut = vi.fn(() => shell.logout())
    const controller = createProfileController({
      client: profileClient().client,
      uuid: UUID,
      session: 'live',
      queryClient,
      language: language(),
      signOut,
      now: () => NOW,
    })
    await controller.load()

    controller.askSignOut()
    await controller.confirmSignOut()

    expect(signOut).toHaveBeenCalledTimes(1)
    expect(shell.status()).toBe('signedOut')
    expect(client.session()).toBeNull()
    expect(savedCopyUpdatedAt(queryClient)).toBeNull()
    expect(queryClient.getQueryData(keys.profile())).toBeUndefined()
    expect(store.read(CACHE_STORAGE_KEY)).toBeNull()
    shell.dispose()
  })

  it('hides the sign-out in a Saved copy, which is already signed out', async () => {
    const queryClient = createQueryClient()
    queryClient.setQueryData(keys.profile(), student)
    queryClient.setQueryData(keys.photo(), PHOTO)
    queryClient.setQueryData(keys.enrollments(), [current])
    const calls: string[] = []

    const controller = createProfileController({
      client: {
        getStudent: async () => {
          calls.push('getStudent')
          throw new Error('a Saved copy makes no request')
        },
        getStudentPhoto: async () => {
          calls.push('getStudentPhoto')
          throw new Error('a Saved copy makes no request')
        },
        getEnrollments: async () => {
          calls.push('getEnrollments')
          throw new Error('a Saved copy makes no request')
        },
      },
      uuid: null,
      session: 'saved',
      queryClient,
      language: language(),
      signOut: async () => undefined,
      now: () => NOW,
    })

    await controller.load()

    expect(calls).toEqual([])
    expect(controller.model().state).toBe('saved-copy')
    expect(controller.model().name).toBe('BEN ALI AMINA')
    expect(controller.model().canSignOut).toBe(false)
    controller.askSignOut()
    expect(controller.model().confirming).toBe(false)
  })
})

/** The phone's key-value store, with the direct read a test needs to prove a wipe. */
interface PhoneStore extends KeyValueStore {
  read(key: string): string | null
}

const phoneStore = (): PhoneStore => {
  const items = new Map<string, string>()
  return {
    getItem: async (key) => items.get(key) ?? null,
    setItem: async (key, value) => {
      items.set(key, value)
    },
    removeItem: async (key) => {
      items.delete(key)
    },
    read: (key) => items.get(key) ?? null,
  }
}

/** A session whose end can be driven by the shell, without a network. */
const fakeSessionClient = (
  initial: ReturnType<typeof identity> | null,
): {
  restore(): Promise<ReturnType<typeof identity> | null>
  session(): ReturnType<typeof identity> | null
  onSessionEnded(listener: (ended: ReturnType<typeof identity>) => void): () => void
  endSession(): Promise<void>
} => {
  let current = initial
  const listeners = new Set<(ended: ReturnType<typeof identity>) => void>()
  return {
    restore: async () => current,
    session: () => current,
    onSessionEnded: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    endSession: async () => {
      const ended = current
      current = null
      if (ended !== null) for (const listener of listeners) listener(ended)
    },
  }
}

// Kept out of the happy path so the identity fixture stays the one the card prints.
void asStudentUuid
