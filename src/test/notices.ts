import type {
  Notice,
  NoticeDetail,
  NoticePreview,
} from '@/composables/useNotices'

/** Fixtures de avisos bajo demanda (contrato de la spec 2026-11-21, §5.2, R2). */

export function notice(overrides: Partial<Notice> = {}): Notice {
  return {
    uuid: 'N1',
    tour: 'T1',
    activity: {
      uuid: 'A1',
      title: 'Vuelo MAD-BCN',
      scheduled_at: '2099-12-01T10:00:00Z',
      activity_type_code: 'flight',
    },
    origin: 'cirium_delay',
    status: 'pending',
    channel: 'whatsapp',
    template_slug: 'whatsapp_flight_alert',
    params: {
      flight_number: 'IB3456',
      route: 'MAD → BCN',
      flight_status: 'delayed',
      delay_minutes: 45,
      prev_delay_minutes: 0,
    },
    text_overrides: { flight_status: 'Retrasado 45 min (sale a las 10:45)' },
    title: 'Vuelo IB3456 con 45 min de retraso',
    message: 'Sale a las 10:45',
    expires_at: '2099-12-01T10:45:00Z',
    recipients_count: 0,
    created_at: '2026-11-21T08:00:00Z',
    sent_at: null,
    sent_by_name: null,
    closed_at: null,
    closed_by_name: null,
    close_reason: '',
    notification_uuid: null,
    ...overrides,
  }
}

export function preview(overrides: Partial<NoticePreview> = {}): NoticePreview {
  return {
    channel: 'whatsapp',
    template_slug: 'whatsapp_flight_alert',
    editable_keys: [
      { key: 'flight_status', max_length: 120, value: 'Retrasado 45 min (sale a las 10:45)' },
    ],
    rendered: null,
    variables: {
      recipient_name: 'Ana',
      activity_flight_number: 'IB3456',
      flight_status: 'Retrasado 45 min (sale a las 10:45)',
    },
    people: [
      {
        contact_uuid: 'c-1',
        name: 'Ana Pérez',
        has_phone: true,
        has_email: true,
        has_account: false,
        sources: ['default_group'],
      },
      {
        contact_uuid: 'c-2',
        name: 'Luis Gil',
        has_phone: false,
        has_email: true,
        has_account: true,
        sources: ['default_group'],
      },
    ],
    counts: { total: 2, reachable: 1, no_phone: 1, no_email: 0, no_account: 1 },
    // Forma del TM: el backend omite `cost_usd` (solo lo manda al Super Admin).
    cost: { whatsapp: 12, remaining: 120, over_quota: false },
    allowed_channels: ['whatsapp', 'email', 'in_app'],
    allowed_templates: [{ slug: 'whatsapp_flight_alert', name: 'Alerta de vuelo', approved: true }],
    ...overrides,
  }
}

export function noticeDetail(overrides: Partial<NoticeDetail> = {}): NoticeDetail {
  return {
    ...notice(),
    selection: { use_activity_audience: true, groups: [], contacts: [], excluded_contacts: [] },
    preview: preview(),
    ...overrides,
  }
}

/** Borrador de cambio de una actividad (plantillas v2, F4). */
export function changeNotice(overrides: Partial<Notice> = {}): Notice {
  return notice({
    uuid: 'NC1',
    activity: {
      uuid: 'A1',
      title: 'Show',
      scheduled_at: '2099-12-12T20:00:00Z',
      activity_type_code: 'show',
    },
    origin: 'activity_changed',
    channel: 'email',
    template_slug: null,
    params: {
      before_line: 'sáb 12 dic · 21:00H · Sala Apolo',
      after_line: 'sáb 12 dic · 22:00H · Sala Apolo',
      changed_fields: ['scheduled_at', 'end_at'],
      source: 'app',
    },
    text_overrides: {},
    title: 'Cambio en «Show»',
    message: 'Cambio en «Show»: antes …, ahora ….',
    ...overrides,
  })
}

/** Borrador agrupado por día con un cambio y una cancelación. */
export function groupedNotice(overrides: Partial<Notice> = {}): Notice {
  return changeNotice({
    uuid: 'NG1',
    params: {
      grouped: true,
      day: '2099-12-12',
      source: 'import',
      items: [
        {
          activity_uuid: 'A1',
          activity_title: 'Show',
          kind: 'changed',
          before_line: '21:00H',
          after_line: '22:00H',
          changed_fields: ['scheduled_at'],
          expires_at: '2099-12-12T21:00:00Z',
        },
        {
          activity_uuid: 'A2',
          activity_title: 'Prensa',
          kind: 'cancelled',
          before_line: '12:00H · Hotel',
          expires_at: '2099-12-12T11:00:00Z',
        },
      ],
    },
    title: 'Cambios en la agenda del 12/12',
    ...overrides,
  })
}
