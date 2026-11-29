import { DateTime } from 'luxon'
import { ApiError } from '@/utils/apiClient'
import { apiErrorCodes } from '@/utils/notificationErrors'
import type { ActivityProposal } from '@/composables/useActivityProposals'

/**
 * Helpers puros del bloque «Propuestas» (fase 2b, spec 2026-11-29 §4.2): códigos de error de
 * `accept`/`reject` y agrupación por día local.
 */

/** Errores 400 de `accept` con texto propio (`activityProposals.errors.*`). */
export const PROPOSAL_ERROR_CODES = [
  'hotel_name_required',
  'scheduled_in_past',
  'invalid_end',
  'activity_type_unavailable',
  'invalid_metadata',
] as const
export type ProposalErrorCode = (typeof PROPOSAL_ERROR_CODES)[number]

/** Campo del formulario de edición al que pertenece cada error. */
export const PROPOSAL_ERROR_FIELD: Record<ProposalErrorCode, string | null> = {
  hotel_name_required: 'hotel_name',
  scheduled_in_past: 'scheduled_at',
  invalid_end: 'end_at',
  activity_type_unavailable: null,
  invalid_metadata: null,
}

/**
 * 409 `not_suggested`/`proposal_stale`: la propuesta ya no está pendiente, o al revalidarla en
 * `accept` ha cambiado (p. ej. sus horas) respecto a lo que se veía.
 */
export function isProposalConflict(e: unknown): boolean {
  return e instanceof ApiError && e.status === 409
}

/** Primer código conocido de un 400 de `accept`, o `null`. */
export function proposalErrorCode(e: unknown): ProposalErrorCode | null {
  if (!(e instanceof ApiError) || e.status !== 400) return null
  const codes = apiErrorCodes(e)
  return PROPOSAL_ERROR_CODES.find((c) => codes.includes(c)) ?? null
}

/** Copia ordenada por `scheduled_at` (y uuid, para un orden estable). */
export function sortProposals(items: ActivityProposal[]): ActivityProposal[] {
  return [...items].sort(
    (a, b) =>
      DateTime.fromISO(a.scheduled_at).toMillis() - DateTime.fromISO(b.scheduled_at).toMillis() ||
      a.uuid.localeCompare(b.uuid)
  )
}

export interface ProposalDayGroup {
  /** `yyyy-MM-dd` en la zona de la primera propuesta del día. */
  day: string
  /** Zona en la que se calculó el día (la de la propuesta, o la de respaldo). */
  zone: string
  items: ActivityProposal[]
}

/**
 * Agrupa por día local (zona de cada propuesta, o `zoneFallback` si no trae) respetando el orden
 * por `scheduled_at`.
 */
export function groupProposalsByDay(
  items: ActivityProposal[],
  zoneFallback: string
): ProposalDayGroup[] {
  const groups: ProposalDayGroup[] = []
  for (const p of sortProposals(items)) {
    const zone = p.timezone || zoneFallback
    const dt = DateTime.fromISO(p.scheduled_at, { zone: 'utc' }).setZone(zone)
    const day = dt.isValid ? dt.toISODate()! : ''
    const last = groups[groups.length - 1]
    if (last && last.day === day) last.items.push(p)
    else groups.push({ day, zone, items: [p] })
  }
  return groups
}
