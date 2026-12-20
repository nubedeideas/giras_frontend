import type { TmAction, TmActionDetail } from '@/composables/useTmActions'

/**
 * Fixtures de acciones del TM (spec 2026-12-19-conector §5.8, alineadas con
 * `apps/tm_actions/serializers.py`). Gira en Europe/Madrid (UTC+1 en diciembre): `deadline_at`
 * 17:40Z → «18:40H», `hard_deadline_at` 12:45Z del día siguiente → «13:45H».
 */

export function tmAction(overrides: Partial<TmAction> = {}): TmAction {
  return {
    uuid: 'TA1',
    created_at: '2099-12-11T17:10:00Z',
    type: 'approve_change_batch',
    status: 'pending',
    delivery: 'whatsapp_action',
    auto_execute: true,
    sent_at: '2099-12-11T17:10:00Z',
    deadline_at: '2099-12-11T17:40:00Z',
    hard_deadline_at: '2099-12-12T12:45:00Z',
    paused: false,
    resolved_at: null,
    resolved_via: null,
    resolved_by_name: null,
    recipient_name: 'Ana',
    headline: '1 cambio · 2 avisos',
    counts: { changes: 1, notices: 2, reminders_now: 1, reminders_rescheduled: 1 },
    result: {},
    tour_timezone: 'Europe/Madrid',
    timezone: 'Europe/Madrid',
    close_reason: null,
    ...overrides,
  }
}

export function tmActionDetail(overrides: Partial<TmActionDetail> = {}): TmActionDetail {
  return {
    ...tmAction(),
    version: 'v1',
    summary: {
      version: 'v1',
      deadline: '2099-12-12T12:45:00Z',
      changes: [
        {
          activity_uuid: 'A1',
          title: 'Traslado al recinto',
          kind: 'changed',
          before_line: '12/12 a las 15:00 · Hotel Arts',
          after_line: '12/12 a las 16:00 · Hotel Arts',
        },
      ],
      reminders_rescheduled: [
        {
          activity_uuid: 'A1',
          step_minutes: 120,
          old_at: '2099-12-12T12:00:00Z',
          new_at: '2099-12-12T13:00:00Z',
        },
      ],
      notices: { count: 2, by_channel: { whatsapp: 1, email: 1, in_app: 0 } },
      people: [
        { name: 'Luis', channel: 'whatsapp', kind: 'changed', manual_added: false },
        { name: 'Marta', channel: 'email', kind: 'changed', manual_added: true },
      ],
      excluded: [{ name: 'Pablo' }],
      reminders_now: [{ activity_uuid: 'A2', title: 'Prueba de sonido', step_minutes: 60 }],
    },
    change_notice_uuids: ['C1'],
    events: [],
    heartbeat_seconds: 60,
    ...overrides,
  }
}

export const tmPage = (results: TmAction[], next: string | null = null) => ({
  count: results.length,
  next,
  previous: null,
  results,
})

/** Error envuelto como `apps.core.exceptions` (`details.code` en lista). */
export function tmError(status: number, details: Record<string, unknown>) {
  return { success: false, error: { message: 'x', status_code: status, details } }
}

/**
 * Acción de C4 (`cirium_flight_notice`, plan 2026-12-20 §3.3): retraso de 45 min del IB3100 con
 * salida en Europe/Madrid. `expected_departure` 10:15Z → «11:15H» en Madrid (el runner va en UTC).
 */
export function ciriumActionDetail(overrides: Partial<TmActionDetail> = {}): TmActionDetail {
  return {
    ...tmAction({
      type: 'cirium_flight_notice',
      headline: 'Vuelo IB3100 retrasado 45 min',
      counts: { people: 6 },
      deadline_at: '2099-12-12T09:55:00Z',
      hard_deadline_at: '2099-12-12T10:00:00Z',
    }),
    version: 'cv1',
    summary: {
      notice_uuid: 'N1',
      activity_uuid: 'A1',
      kind: 'delay',
      flight_number: 'IB3100',
      route: 'MAD→BCN',
      flight_status_label: 'Retrasado 45 min (sale a las 11:15)',
      delay_minutes: 45,
      shift_minutes: 0,
      scheduled_departure: '2099-12-12T09:30:00Z',
      expected_departure: '2099-12-12T10:15:00Z',
      timezone: 'Europe/Madrid',
      people: 6,
      by_channel: { whatsapp: 5, email: 1 },
      email_fallback_expected: false,
    },
    change_notice_uuids: [],
    events: [],
    heartbeat_seconds: 60,
    ...overrides,
  }
}
