/**
 * The local "appeal sent" marker (inventory, "Write states"): after a 2xx the action stays
 * disabled until the next grades read supplies `recoursDemande` from MESRS. It is kept per
 * enrollment and module, so two enrollments never share one marker.
 */
const sent = new Set<string>()

export const appealKey = (diaId: number | null, moduleId: string): string =>
  `${diaId ?? 0}:${moduleId}`

export const markAppealSent = (key: string): void => {
  sent.add(key)
}

export const isAppealSent = (key: string): boolean => sent.has(key)

export const forgetAppealSent = (key: string): void => {
  sent.delete(key)
}
