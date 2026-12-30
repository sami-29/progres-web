import type { Discharge, DischargeStatus } from '@progres/client'

const LEVELS = ['department', 'faculty', 'library', 'residence', 'scholarship'] as const

/** The certificate as a whole: one refusal refuses it, and it is delivered only when all five are. */
export const overallDischarge = (discharge: Discharge): DischargeStatus => {
  const statuses = LEVELS.map((level) => discharge[level].status)
  if (statuses.includes('blocked')) return 'blocked'
  return statuses.every((status) => status === 'cleared') ? 'cleared' : 'unknown'
}
