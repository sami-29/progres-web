import type { components, operations, paths } from './generated/mesrs'

export type { components, operations, paths }

/** Generated wire names, kept verbatim. Rename once, in the normalisation layer. */
export type Wire = components['schemas']
export type WireIndividu = Wire['Individu']
export type WireDia = Wire['Dia']
export type WireDischarge = Wire['Discharge']
export type WireAnnualReport = Wire['AnnualReport']
export type WireSubjectSchedule = Wire['SubjectSchedule']
export type WireExam = Wire['Exam']
export type WireBanner = Wire['BannerInformation']
export type WireNoteExamen = Wire['NoteExamen']
export type WireNoteCc = Wire['NoteCc']
export type WirePeriod = Wire['Period']
export type WireLoginResponse = Wire['LoginResponse']
