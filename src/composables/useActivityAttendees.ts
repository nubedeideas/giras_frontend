import { ref } from 'vue'
import { apiClient } from '@/utils/apiClient'
import { apiErrorCode, type Translate } from '@/utils/reminders'

// ─── Types ────────────────────────────────────────────────────────────────────
// Shape de GET/PUT /api/events/activities/{uuid}/attendees/ (apps/events/views.py,
// ActivityViewSet.attendees; spec 2026-11-30 §5.2). GET: miembro; PUT: admin o staff.

export interface ActivityAttendee {
  contact: { uuid: string; display_name: string; role_label: string; has_phone: boolean }
  in_tour: boolean
  /** false si in_tour=false */
  show_in_day_sheet: boolean
}

export interface AttendeeEntry {
  contact_uuid: string
  /** Omitido: la marca se queda como estaba */
  show_in_day_sheet?: boolean
}

interface AttendeesResponse {
  attendees: ActivityAttendee[]
}

const path = (activityUuid: string) =>
  `/events/activities/${encodeURIComponent(activityUuid)}/attendees/`

export function useActivityAttendees() {
  const loading = ref(false)
  const error = ref('')

  /** GET /api/events/activities/{uuid}/attendees/ */
  async function get(activityUuid: string): Promise<ActivityAttendee[]> {
    loading.value = true
    error.value = ''
    try {
      const data = await apiClient.get<AttendeesResponse>(path(activityUuid), {
        fallback: 'Error al cargar los participantes',
      })
      return data.attendees
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Error al cargar los participantes'
      throw e
    } finally {
      loading.value = false
    }
  }

  /** PUT /api/events/activities/{uuid}/attendees/: sustituye el conjunto entero (máx. 50). */
  async function replace(
    activityUuid: string,
    entries: AttendeeEntry[]
  ): Promise<ActivityAttendee[]> {
    const data = await apiClient.put<AttendeesResponse>(
      path(activityUuid),
      { attendees: entries },
      { fallback: 'Error al guardar los participantes' }
    )
    return data.attendees
  }

  return { loading, error, get, replace }
}

/**
 * Mensaje del PUT fallido: nunca el código crudo (`contact_not_in_tour`). `patched`: el PATCH de
 * la actividad sí se aplicó (si no, decir «se guardó la actividad» sería falso).
 */
export function attendeesSaveErrorMessage(e: unknown, t: Translate, patched = true): string {
  const base = t(
    patched ? 'activityForm.participants.saveError' : 'activityForm.participants.saveErrorOnly'
  )
  return apiErrorCode(e) === 'contact_not_in_tour'
    ? `${base} ${t('activityForm.participants.notInTour')}`
    : base
}
