import {
  InvalidCredentialsError,
  RequestTimeoutError,
  TooManyAttemptsError,
  UpstreamError,
  type LoginCredentials,
  type ProgresClient,
} from '@progres/client'

/** The client surface sign-in needs; `ProgresClient` satisfies it. */
export type SignInClient = Pick<ProgresClient, 'getMfaStatus' | 'login'>

export type SignInStep =
  | 'idle'
  | 'checking'
  | 'password'
  | 'secondFactor'
  | 'submitting'
  | 'signedIn'

/** Named failures, so the screen picks the catalogue message instead of reading error text. */
export type SignInFailure =
  | 'invalidCredentials'
  | 'tooManyAttempts'
  | 'upstream'
  | 'offline'

export interface SignInState {
  readonly step: SignInStep
  readonly matricule: string
  readonly requiresSecondFactor: boolean
  readonly failure: SignInFailure | null
  /** Increments when Back must empty the password field (the web screen's Retour rule). */
  readonly passwordEntry: number
}

export interface SignInFlow {
  state(): SignInState
  subscribe(listener: (state: SignInState) => void): () => void
  begin(matricule: string): Promise<void>
  submitPassword(password: string): Promise<void>
  submitSecondFactor(code: string, password: string): Promise<void>
  back(): void
}

const INITIAL: SignInState = {
  step: 'idle',
  matricule: '',
  requiresSecondFactor: false,
  failure: null,
  passwordEntry: 0,
}

const failureFor = (error: unknown): SignInFailure => {
  if (error instanceof InvalidCredentialsError) return 'invalidCredentials'
  if (error instanceof TooManyAttemptsError) return 'tooManyAttempts'
  // Web calls a timed-out request an upstream failure; only a request that never
  // reached MESRS is offline.
  if (error instanceof RequestTimeoutError) return 'upstream'
  if (error instanceof UpstreamError) return error.status === null ? 'offline' : 'upstream'
  return 'upstream'
}

/**
 * The two-phase sign-in as a small state machine. The component owns the password and
 * code fields; this flow receives them only to submit and never stores them (ADR 0003).
 */
export function createSignInFlow(client: SignInClient): SignInFlow {
  let state: SignInState = INITIAL
  const listeners = new Set<(state: SignInState) => void>()

  const update = (next: Partial<SignInState>): void => {
    state = { ...state, ...next }
    for (const listener of [...listeners]) listener(state)
  }

  const signIn = async (password: string, code?: string): Promise<void> => {
    const { matricule, requiresSecondFactor } = state
    update({ step: 'submitting', failure: null })
    const credentials: LoginCredentials =
      code === undefined
        ? { username: matricule, password }
        : { username: matricule, password, code }
    try {
      await client.login(credentials)
      update({ step: 'signedIn' })
    } catch (error) {
      update({
        step: requiresSecondFactor ? 'secondFactor' : 'password',
        failure: failureFor(error),
      })
    }
  }

  return {
    state: () => state,

    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    begin: async (matricule) => {
      if (state.step === 'checking' || state.step === 'submitting') return
      const username = matricule.trim()
      if (username === '') return
      update({ step: 'checking', matricule: username, failure: null })
      try {
        const requiresSecondFactor = await client.getMfaStatus(username)
        update({
          step: requiresSecondFactor ? 'secondFactor' : 'password',
          requiresSecondFactor,
        })
      } catch (error) {
        update({ step: 'idle', failure: failureFor(error) })
      }
    },

    submitPassword: async (password) => {
      if (state.step !== 'password') return
      await signIn(password)
    },

    submitSecondFactor: async (code, password) => {
      if (state.step !== 'secondFactor') return
      await signIn(password, code)
    },

    back: () => {
      if (state.step === 'submitting' || state.step === 'signedIn') return
      update({
        step: 'idle',
        failure: null,
        requiresSecondFactor: false,
        passwordEntry: state.passwordEntry + 1,
      })
    },
  }
}
