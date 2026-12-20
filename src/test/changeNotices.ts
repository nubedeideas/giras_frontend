import type {
  ChangeNotice,
  ChangeNoticeDetail,
  ChangeNoticePerson,
} from '@/composables/useChangeNotices'

/**
 * Fixtures de avisos de cambios (contrato de la spec 2026-12-19, §5.12, alineado con
 * `change_notice_serializers.py`). Horas en UTC con la actividad en Europe/Madrid (UTC+1 en
 * diciembre): `due_at` 17:10Z → «18:10H».
 */

export function changeNotice(overrides: Partial<ChangeNotice> = {}): ChangeNotice {
  return {
    uuid: 'C1',
    created_at: '2099-12-11T17:00:00Z',
    source: 'app',
    kind: 'changed',
    mode: 'automatic',
    activity: {
      uuid: 'A1',
      title: 'Traslado al recinto',
      timezone: 'Europe/Madrid',
      scheduled_at: '2099-12-12T15:00:00Z',
    },
    before_line: '12/12 a las 15:00 · Hotel Arts',
    after_line: '12/12 a las 16:00 · Hotel Arts',
    status: 'pending',
    due_at: '2099-12-11T17:10:00Z',
    counts: {
      held: 0,
      pending: 2,
      sent: 0,
      day_sheet: 0,
      merged_reminder: 0,
      cancelled: 0,
      dropped: 0,
      failed: 0,
    },
    channels: { whatsapp: 2, email: 0, in_app: 0 },
    released_via: null,
    ...overrides,
  }
}

export function person(overrides: Partial<ChangeNoticePerson> = {}): ChangeNoticePerson {
  return {
    item_uuid: 'I1',
    name: 'Ana Pérez',
    channel: 'whatsapp',
    status: 'open',
    sent_at: null,
    confirmation: null,
    reason: 'preview',
    kind: 'changed',
    editable: true,
    added_by_name: null,
    added_at: null,
    excluded_by_name: null,
    excluded_at: null,
    released_by_name: null,
    ...overrides,
  }
}

export function changeDetail(overrides: Partial<ChangeNoticeDetail> = {}): ChangeNoticeDetail {
  return {
    ...changeNotice(),
    people: [person(), person({ item_uuid: 'I2', name: 'Luis Gil', channel: 'email' })],
    summary: null,
    channel_note: null,
    ...overrides,
  }
}

export function heldNotice(overrides: Partial<ChangeNotice> = {}): ChangeNotice {
  return changeNotice({
    mode: 'manual',
    status: 'held',
    counts: { ...changeNotice().counts, pending: 0, held: 1 },
    channels: { whatsapp: 1, email: 0, in_app: 0 },
    ...overrides,
  })
}

export function heldDetail(overrides: Partial<ChangeNoticeDetail> = {}): ChangeNoticeDetail {
  return {
    ...heldNotice(),
    people: [person({ status: 'held' })],
    summary: {
      version: 'abc',
      deadline: '2099-12-12T13:45:00Z',
      changes: [],
      reminders_rescheduled: [
        {
          activity_uuid: 'A1',
          step_minutes: 120,
          old_at: '2099-12-12T13:00:00Z',
          new_at: '2099-12-12T14:00:00Z',
        },
      ],
      notices: { count: 1, by_channel: { whatsapp: 1, email: 0, in_app: 0 } },
      people: [{ name: 'Ana Pérez', channel: 'whatsapp', kind: 'changed', manual_added: false }],
      excluded: [],
    },
    channel_note: null,
    ...overrides,
  }
}

export function page<T>(results: T[]) {
  return { count: results.length, next: null, previous: null, results }
}

/** Error envuelto como `_notice_error` del backend (`details.code` en lista). */
export function wrappedError(code: string, status = 409, field = 'status') {
  return {
    success: false,
    error: {
      message: 'x',
      status_code: status,
      details: { [field]: ['x'], code: [code] },
    },
  }
}
