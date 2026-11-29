import type { CalendarSubscription, GoogleCalendarItem } from '@/composables/useCalendarImport'
import type { IcalSubscription } from '@/composables/useIcalSubscriptions'
import { icalSub } from '@/test/icalSubscriptions'

/** Calendario de la cuenta de Google (`GET /integrations/calendars/google_calendars/`). */
export function googleCal(overrides: Partial<GoogleCalendarItem> = {}): GoogleCalendarItem {
  return {
    id: 'primary@gmail.com',
    summary: 'Personal',
    description: '',
    primary: true,
    access_role: 'owner',
    ...overrides,
  }
}

/** `CalendarSubscription` del usuario (`GET /integrations/calendars/`, F5b-1 con `uuid`). */
export function calendarSub(overrides: Partial<CalendarSubscription> = {}): CalendarSubscription {
  return {
    id: 1,
    uuid: 'C1',
    calendar_id: 'primary@gmail.com',
    calendar_name: 'Personal',
    is_active: true,
    sync_enabled: true,
    last_synced_at: null,
    webhook_status: 'active',
    has_valid_webhook: true,
    error_count: 0,
    last_error: '',
    ...overrides,
  }
}

/** Vinculación de Google (`IcalSubscription` con `provider="google"`, §3.3.4). */
export function googleLink(overrides: Partial<IcalSubscription> = {}): IcalSubscription {
  return icalSub({
    uuid: 'L1',
    provider: 'google',
    google_calendar: { uuid: 'C1', name: 'Personal' },
    name: 'Personal',
    url_display: '',
    ...overrides,
  })
}

/** 403 plano de "falta el permiso de Google Calendar" (`google_scope_missing_response`). */
export function calendarScopeMissing(connected = true) {
  return {
    code: 'google_scope_missing',
    detail: 'Conecta Google Calendar.',
    purpose: 'calendar',
    required_scopes: ['https://www.googleapis.com/auth/calendar.readonly'],
    connected,
  }
}

/** Estado de Google con o sin el permiso de Calendar. */
export function googleCalendarStatus(calendar: boolean) {
  return {
    connected: true,
    account_email: 'tm@giras.pro',
    granted_scopes: [],
    features: { calendar, contacts: false, sheets: false },
    connected_at: '2026-11-20T10:00:00Z',
  }
}

/** DRF paginado. */
export function page<T>(results: T[]) {
  return { count: results.length, next: null, previous: null, results }
}
