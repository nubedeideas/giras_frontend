import { apiClient } from '@/utils/apiClient'
import { toArray } from '@/utils/pagination'
import type { Paginated } from '@/types'

// ─── Types ────────────────────────────────────────────────────────────────────

/** Shape from CalendarSubscriptionSerializer */
export interface CalendarSubscription {
  id: number
  /** F5b-1: lo pide el alta de la vinculación con la gira (`google_calendar`). */
  uuid: string
  calendar_id: string
  calendar_name: string
  is_active: boolean
  sync_enabled: boolean
  last_synced_at: string | null
  webhook_status: 'active' | 'expired' | 'not_registered'
  has_valid_webhook: boolean
  error_count: number
  last_error: string
}

/** Shape from SyncStatsSerializer */
export interface SyncStats {
  created: number
  updated: number
  deleted: number
  routed: number
  ambiguous: number
  no_match: number
  errors: string[]
}

// ─── Composable ───────────────────────────────────────────────────────────────

/** Shape of a Google Calendar list entry */
export interface GoogleCalendarItem {
  id: string
  summary: string
  description: string
  primary: boolean
  access_role: string
}

/**
 * `CalendarSubscription` del usuario (una por calendario de Google). F5b-1: el flujo de
 * `ImportedEvent`/`bulk_smart_import` se retiró; los eventos de Google llegan como borradores de
 * la vinculación con la gira (`useGoogleCalendarLink`).
 */
export function useCalendarImport() {
  /** GET /api/integrations/calendars/google_calendars/ — calendarios disponibles en la cuenta de Google */
  function listGoogleCalendars(): Promise<GoogleCalendarItem[]> {
    return apiClient.get<GoogleCalendarItem[]>('/integrations/calendars/google_calendars/', {
      fallback: 'No se pudo obtener la lista de calendarios de Google',
    })
  }

  /** GET /api/integrations/calendars/ — calendarios suscritos del usuario */
  async function listCalendars(): Promise<CalendarSubscription[]> {
    const data = await apiClient.get<Paginated<CalendarSubscription> | CalendarSubscription[]>(
      '/integrations/calendars/',
      { fallback: 'Error al cargar calendarios' }
    )
    return toArray(data)
  }

  /**
   * POST /api/integrations/calendars/{id}/sync_now/
   * Sincronización síncrona: espera resultado con stats.
   */
  function syncCalendarNow(subscriptionId: number): Promise<SyncStats> {
    return apiClient.post<SyncStats>(
      `/integrations/calendars/${subscriptionId}/sync_now/`,
      undefined,
      { fallback: 'Error al sincronizar el calendario' }
    )
  }

  /** POST /api/integrations/calendars/ — connect a new calendar subscription */
  function createCalendar(calendarId: string, calendarName: string): Promise<CalendarSubscription> {
    return apiClient.post<CalendarSubscription>(
      '/integrations/calendars/',
      { calendar_id: calendarId, calendar_name: calendarName },
      { fallback: 'Error al conectar el calendario' }
    )
  }

  /** DELETE /api/integrations/calendars/{id}/ — disconnect a calendar subscription */
  function deleteCalendar(subscriptionId: number): Promise<void> {
    return apiClient.delete(`/integrations/calendars/${subscriptionId}/`, {
      fallback: 'Error al desconectar el calendario',
    })
  }

  return {
    listGoogleCalendars,
    listCalendars,
    syncCalendarNow,
    createCalendar,
    deleteCalendar,
  }
}
