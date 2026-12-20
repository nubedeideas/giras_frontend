import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { inboxItem } from '@/test/inbox'
import type { InboxItem } from '@/composables/useInbox'
import { formatInboxItem, goToInboxTarget, inboxTargetLocation, isNoticeTarget } from './inbox'

const t = i18n.global.t

function fmt(overrides: Parameters<typeof inboxItem>[0]) {
  return formatInboxItem(inboxItem(overrides), t)
}

beforeEach(() => {
  i18n.global.locale.value = 'es'
})

describe('formatInboxItem', () => {
  it('formats each kind in es and en', () => {
    const conflict = {
      kind: 'schedule_conflict',
      params: {
        conflict_type: 'overlap',
        activity_a_title: 'Prueba de sonido',
        activity_b_title: 'Entrevista',
      },
    }
    const delay = {
      kind: 'flight_delay',
      params: {
        flight_number: 'IB3456',
        route: 'MAD → BCN',
        delay_minutes: 45,
        prev_delay_minutes: 20,
        gate: 'B12',
      },
    }
    const cancelled = { kind: 'flight_cancelled', params: { flight_number: 'VY1000' } }
    const diverted = { kind: 'flight_diverted', params: { flight_number: 'VY1000' } }
    const warning = {
      kind: 'plan_limit',
      params: { percentage: 80, used: 400, limit: 500, plan_name: 'Starter' },
    }
    const reached = {
      kind: 'plan_limit',
      params: { percentage: 100, used: 500, limit: 500, plan_name: 'Starter' },
    }

    expect(fmt(conflict)).toEqual({
      title: 'Conflicto de agenda',
      body: '«Prueba de sonido» se solapa con «Entrevista».',
    })
    expect(
      fmt({ ...conflict, params: { ...conflict.params, conflict_type: 'travel_time' } }).body
    ).toBe('No hay tiempo suficiente para llegar de «Prueba de sonido» a «Entrevista».')
    expect(fmt(delay)).toEqual({
      title: 'Vuelo IB3456 con 45 min de retraso',
      body: 'MAD → BCN. Antes llevaba 20 min de retraso. Puerta B12.',
    })
    expect(fmt(cancelled)).toEqual({
      title: 'Vuelo VY1000 cancelado',
      body: 'Contacta con la aerolínea para buscar alternativas.',
    })
    expect(fmt(diverted).title).toBe('Vuelo VY1000 desviado')
    expect(fmt(warning)).toEqual({
      title: 'Has usado el 80 % de tus notificaciones',
      body: 'La gira Gira Norte lleva 400 de 500 notificaciones de WhatsApp del plan Starter.',
    })
    expect(fmt(reached)).toEqual({
      title: 'Has alcanzado el límite de notificaciones',
      body: 'La gira Gira Norte ha usado las 500 notificaciones de WhatsApp del plan Starter. Cambia de plan para seguir enviando.',
    })

    i18n.global.locale.value = 'en'
    expect(fmt(conflict)).toEqual({
      title: 'Schedule conflict',
      body: '"Prueba de sonido" overlaps with "Entrevista".',
    })
    expect(fmt(delay)).toEqual({
      title: 'Flight IB3456 delayed 45 min',
      body: 'MAD → BCN. Previous delay: 20 min. Gate B12.',
    })
    expect(fmt(cancelled).title).toBe('Flight VY1000 cancelled')
    expect(fmt(diverted).body).toBe('Check the new destination with the airline.')
    expect(fmt(warning).title).toBe("You've used 80% of your notifications")
    expect(fmt(reached).title).toBe("You've reached your notification limit")
    expect(fmt({ kind: 'delivery_failed', params: { failed_count: 2 } }).title).toBe(
      'Undelivered messages'
    )
  })

  it('falls back to title and body for message and unknown kind', () => {
    const msg = fmt({ kind: 'message', title: 'Cambio de hotel', body: '<b>Ojo</b> al check-in' })
    expect(msg).toEqual({ title: 'Cambio de hotel', body: '<b>Ojo</b> al check-in' })
    i18n.global.locale.value = 'en'
    expect(fmt({ kind: 'message', title: 'Cambio de hotel', body: 'x' }).title).toBe(
      'Cambio de hotel'
    )
    expect(fmt({ kind: 'future_kind', title: 'Algo nuevo', body: 'Detalle' })).toEqual({
      title: 'Algo nuevo',
      body: 'Detalle',
    })
    // Sin los params necesarios, se usa la copia del backend.
    expect(fmt({ kind: 'flight_delay', params: {}, title: 'T', body: 'B' })).toEqual({
      title: 'T',
      body: 'B',
    })
    expect(fmt({ kind: 'schedule_conflict', params: {}, body: 'B' })).toEqual({
      title: 'Schedule conflict',
      body: 'B',
    })
  })

  it('omits empty route in flight delay', () => {
    const r = fmt({
      kind: 'flight_delay',
      params: {
        flight_number: 'IB1',
        route: '',
        delay_minutes: 60,
        prev_delay_minutes: 45,
        gate: '',
      },
    })
    expect(r.body).toBe('Antes llevaba 45 min de retraso.')
    i18n.global.locale.value = 'en'
    const en = fmt({
      kind: 'flight_delay',
      params: { flight_number: 'IB1', delay_minutes: 60, prev_delay_minutes: 45 },
    })
    expect(en.body).toBe('Previous delay: 45 min.')
  })

  it('plan_limit al 100 % con automatic_degraded añade la frase de degradación', () => {
    const params = { percentage: 100, used: 500, limit: 500, plan_name: 'Starter' }
    expect(fmt({ kind: 'plan_limit', params: { ...params, automatic_degraded: true } }).body).toBe(
      'La gira Gira Norte ha usado las 500 notificaciones de WhatsApp del plan Starter. Cambia de plan para seguir enviando. Los recordatorios automáticos pasan a email y aviso en la app, y no se envía ningún WhatsApp hasta que cambies de plan.'
    )
    expect(fmt({ kind: 'plan_limit', params }).body).not.toContain('recordatorios automáticos')
    expect(
      fmt({ kind: 'plan_limit', params: { ...params, percentage: 80, automatic_degraded: true } })
        .body
    ).not.toContain('recordatorios automáticos')
  })

  it('plan_limit con suscripción no activa usa su propio texto, sin porcentaje', () => {
    const item = fmt({
      kind: 'plan_limit',
      params: { automatic_degraded: true, reason: 'subscription_inactive', plan_name: 'Starter', status: 'pending' },
    })
    expect(item.title).toBe('Tu plan aún no está activo')
    expect(item.body).toBe(
      'El plan Starter de la gira Gira Norte todavía no está activo. Los recordatorios automáticos pasan a email y aviso en la app, y no se envía ningún WhatsApp hasta que cambies de plan.'
    )
  })

  it('pluralizes delivery_failed', () => {
    expect(
      fmt({ kind: 'delivery_failed', params: { failed_count: 1, date: '2026-11-21' } }).body
    ).toBe('1 envío de Gira Norte no se ha entregado hoy. Revisa los fallos en Informes.')
    expect(
      fmt({ kind: 'delivery_failed', params: { failed_count: 3, date: '2026-11-21' } }).body
    ).toBe('3 envíos de Gira Norte no se han entregado hoy. Revisa los fallos en Informes.')
    i18n.global.locale.value = 'en'
    expect(fmt({ kind: 'delivery_failed', params: { failed_count: 1 } }).body).toBe(
      "1 message from Gira Norte wasn't delivered today. Check the failures in Reports."
    )
    expect(fmt({ kind: 'delivery_failed', params: { failed_count: 4 } }).body).toBe(
      "4 messages from Gira Norte weren't delivered today. Check the failures in Reports."
    )
  })
})

describe('formatInboxItem: billing_discrepancy', () => {
  it('formats billing_discrepancy in es and en with plural', () => {
    const one = {
      kind: 'billing_discrepancy',
      tour: null,
      params: { new_count: 1, date: '2026-11-21' },
    }
    const many = { ...one, params: { new_count: 4, date: '2026-11-21' } }
    expect(fmt(one)).toEqual({
      title: 'Discrepancias en la facturación de Twilio',
      body: '1 discrepancia nueva en la auditoría de Twilio.',
    })
    expect(fmt(many).body).toBe('4 discrepancias nuevas en la auditoría de Twilio.')
    i18n.global.locale.value = 'en'
    expect(fmt(one)).toEqual({
      title: 'Twilio billing discrepancies',
      body: '1 new discrepancy in the Twilio audit.',
    })
    expect(fmt(many).body).toBe('4 new discrepancies in the Twilio audit.')
    // Sin `new_count`, cuerpo del backend.
    expect(fmt({ kind: 'billing_discrepancy', params: {}, body: 'B' }).body).toBe('B')
  })
})

describe('inboxTargetLocation', () => {
  const target = (type: string, activity_uuid: string | null = null) =>
    inboxItem({
      target: { type: type as never, tour_uuid: 'T1', activity_uuid, conflict_uuid: null },
    })

  it('maps every target type to a route', () => {
    expect(inboxTargetLocation(target('activity', 'A1'))).toEqual({
      path: '/events',
      query: { activity: 'A1' },
    })
    expect(inboxTargetLocation(target('conflict'))).toEqual({
      path: '/tour',
      query: { tab: 'conflicts' },
    })
    expect(inboxTargetLocation(target('plan'))).toEqual({
      path: '/settings',
      query: { tab: 'subscription' },
    })
    expect(inboxTargetLocation(target('reports'))).toEqual({ path: '/reports' })
  })

  it('maps admin_costs target to admin costs tab with discrepancies open', async () => {
    const item = inboxItem({
      kind: 'billing_discrepancy',
      tour: null,
      target: { type: 'admin_costs', tour_uuid: null, activity_uuid: null, conflict_uuid: null },
    })
    expect(inboxTargetLocation(item)).toEqual({ path: '/admin', query: { tab: 'costs', section: 'discrepancies' } })
    const router = { push: vi.fn().mockResolvedValue(undefined) }
    const tours = { setActiveTourByUuid: vi.fn(() => true) }
    expect(await goToInboxTarget(item, router, tours)).toBe(true)
    expect(router.push).toHaveBeenCalledWith({ path: '/admin', query: { tab: 'costs', section: 'discrepancies' } })
    expect(tours.setActiveTourByUuid).not.toHaveBeenCalled()
  })

  it('returns null for none and missing activity uuid', () => {
    expect(inboxTargetLocation(target('none'))).toBeNull()
    expect(inboxTargetLocation(target('activity', null))).toBeNull()
  })

  it('goToInboxTarget activates the tour and pushes only with a destination', async () => {
    const router = { push: vi.fn().mockResolvedValue(undefined) }
    const tours = { setActiveTourByUuid: vi.fn(() => true) }
    expect(await goToInboxTarget(target('reports'), router, tours)).toBe(true)
    expect(tours.setActiveTourByUuid).toHaveBeenCalledWith('T1')
    expect(router.push).toHaveBeenCalledWith({ path: '/reports' })

    router.push.mockClear()
    tours.setActiveTourByUuid.mockClear()
    expect(await goToInboxTarget(target('none'), router, tours)).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
    expect(tours.setActiveTourByUuid).not.toHaveBeenCalled()
  })
})

describe('avisos bajo demanda (R2)', () => {
  it('formatea flight_early en es y en', () => {
    const item = {
      kind: 'flight_early',
      params: { flight_number: 'IB3456', minutes: 35, route: 'MAD → BCN', notice_uuid: 'N1' },
    }
    expect(fmt(item)).toEqual({
      title: 'Vuelo IB3456 adelantado 35 min',
      body: 'MAD → BCN. Revisa el aviso y envíalo al equipo.',
    })
    i18n.global.locale.value = 'en'
    expect(fmt(item).title).toBe('Flight IB3456 departing 35 min early')
  })

  it('flight_early sin ruta no empieza por ". " y sin params cae a la copia del backend', () => {
    expect(fmt({ kind: 'flight_early', params: { flight_number: 'IB1', minutes: -20 } })).toEqual({
      title: 'Vuelo IB1 adelantado 20 min',
      body: 'Revisa el aviso y envíalo al equipo.',
    })
    expect(fmt({ kind: 'flight_early', params: {}, title: 'T', body: 'B' })).toEqual({
      title: 'T',
      body: 'B',
    })
  })

  it('destino notice lleva a la pestaña Avisos con el aviso abierto', () => {
    const item = inboxItem({
      kind: 'flight_delay',
      target: {
        type: 'notice',
        tour_uuid: 'T1',
        activity_uuid: 'A1',
        conflict_uuid: null,
        notice_uuid: 'N1',
      },
    })
    expect(inboxTargetLocation(item)).toEqual({
      path: '/tour',
      query: { tab: 'notices', notice: 'N1' },
    })
  })

  it('destino notice sin uuid en target usa params.notice_uuid, o solo la pestaña', () => {
    const base = { type: 'notice' as const, tour_uuid: 'T1', activity_uuid: null, conflict_uuid: null }
    expect(
      inboxTargetLocation(inboxItem({ params: { notice_uuid: 'N2' }, target: base }))
    ).toEqual({ path: '/tour', query: { tab: 'notices', notice: 'N2' } })
    expect(inboxTargetLocation(inboxItem({ target: base }))).toEqual({
      path: '/tour',
      query: { tab: 'notices' },
    })
  })

  it('goToInboxTarget activa la gira del aviso antes de navegar', async () => {
    const router = { push: vi.fn().mockResolvedValue(undefined) }
    const tours = { setActiveTourByUuid: vi.fn().mockReturnValue(true) }
    const item = inboxItem({
      target: {
        type: 'notice',
        tour_uuid: 'T9',
        activity_uuid: null,
        conflict_uuid: null,
        notice_uuid: 'N1',
      },
    })
    expect(await goToInboxTarget(item, router, tours)).toBe(true)
    expect(tours.setActiveTourByUuid).toHaveBeenCalledWith('T9')
    expect(router.push).toHaveBeenCalledWith({
      path: '/tour',
      query: { tab: 'notices', notice: 'N1' },
    })
  })
})

describe('plan_limit sin porcentaje (cupo fail-closed)', () => {
  const noticeTarget = {
    type: 'notice' as const,
    tour_uuid: 'T1',
    activity_uuid: null,
    conflict_uuid: null,
    notice_uuid: 'N9',
  }

  it('plan_limit_unavailable: el limitador no responde', () => {
    const item = { kind: 'plan_limit', params: { reason: 'plan_limit_unavailable' } }
    expect(fmt(item)).toEqual({
      title: 'No se ha podido comprobar el cupo de WhatsApp',
      body: 'Los envíos se reintentan solos; si persiste, avísanos.',
    })
    i18n.global.locale.value = 'en'
    expect(fmt(item).title).toBe("We couldn't check the WhatsApp quota")
  })

  it('notice_blocked: texto propio y enlace al aviso, sin "Revisar y enviar"', () => {
    const item = inboxItem({
      kind: 'plan_limit',
      params: { reason: 'notice_blocked', notice_uuid: 'N9', notice_origin: 'urgent' },
      target: noticeTarget,
    })
    expect(formatInboxItem(item, t)).toEqual({
      title: 'Un aviso no se ha enviado por WhatsApp',
      body: 'Se ha agotado el cupo del plan. Envíalo por email o en la app, o cambia de plan.',
    })
    expect(inboxTargetLocation(item)).toEqual({
      path: '/tour',
      query: { tab: 'notices', notice: 'N9' },
    })
    expect(isNoticeTarget(item)).toBe(false)
    expect(isNoticeTarget(inboxItem({ kind: 'flight_delay', target: noticeTarget }))).toBe(true)
    i18n.global.locale.value = 'en'
    expect(formatInboxItem(item, t).title).toBe("A notice wasn't sent by WhatsApp")
  })

  it('notice_quota_unavailable: aviso cerrado sin enviarse', () => {
    const item = {
      kind: 'plan_limit',
      params: { reason: 'notice_quota_unavailable', notice_uuid: 'N9' },
    }
    expect(fmt(item)).toEqual({
      title: 'Un aviso se ha cerrado sin enviarse',
      body: 'No se ha podido comprobar el cupo de WhatsApp del plan.',
    })
    i18n.global.locale.value = 'en'
    expect(fmt(item).body).toBe("We couldn't check the plan's WhatsApp quota.")
  })

  it('un reason desconocido sin porcentaje sigue usando la copia del backend', () => {
    expect(
      fmt({ kind: 'plan_limit', params: { reason: 'xyz' }, title: 'T', body: 'B' })
    ).toEqual({ title: 'T', body: 'B' })
  })
})

describe('import_done (F2)', () => {
  const params = {
    job_uuid: 'J1',
    created: 44,
    replaced: 1,
    reminders: 120,
    first_send_at: '2026-11-30T08:00:00Z',
    paused: false,
  }
  // Lo que manda el backend (`import_done_texts`, en la zona de la gira).
  const backend = { title: 'Importación: 44 actividades creadas', body: 'Cuerpo del backend' }

  it('título con las creadas y cuerpo con recordatorios y primer envío en la zona de la gira', () => {
    const text = formatInboxItem(
      inboxItem({ kind: 'import_done', params, ...backend }),
      t,
      'es',
      'Europe/Madrid'
    )
    expect(text.title).toBe('Importación: 44 actividades creadas')
    expect(text.body).toMatch(
      /^También se ha actualizado 1 actividad\. 120 recordatorios programados\. Primer envío: 30 nov/
    )
    expect(text.body).toContain('09:00')
  })

  it('sin la zona de la gira (params no la traen): cuerpo del backend', () => {
    const text = formatInboxItem(inboxItem({ kind: 'import_done', params, ...backend }), t, 'es')
    expect(text.title).toBe('Importación: 44 actividades creadas')
    expect(text.body).toBe('Cuerpo del backend')
  })

  it('solo sustituciones: el título las cuenta (no "0 actividades creadas")', () => {
    const only = { ...params, created: 0, replaced: 3 }
    expect(formatInboxItem(inboxItem({ kind: 'import_done', params: only }), t).title).toBe(
      'Importación: 3 actividades actualizadas'
    )
    expect(
      formatInboxItem(inboxItem({ kind: 'import_done', params: { ...only, replaced: 1 } }), t).title
    ).toBe('Importación: 1 actividad actualizada')
  })

  it('con la gira en pausa, el cuerpo lo dice; singular con una actividad', () => {
    const text = formatInboxItem(
      inboxItem({ kind: 'import_done', params: { ...params, created: 1, replaced: 0, paused: true } }),
      t
    )
    expect(text.title).toBe('Importación: 1 actividad creada')
    expect(text.body).toBe('Los avisos de la gira están en pausa.')
  })

  it('sin recordatorios, sin params o en inglés', () => {
    expect(
      formatInboxItem(
        inboxItem({ kind: 'import_done', params: { ...params, replaced: 0, reminders: 0, first_send_at: '' } }),
        t
      ).body
    ).toBe('No hay recordatorios programados.')
    expect(formatInboxItem(inboxItem({ kind: 'import_done', params: {} }), t)).toEqual({
      title: 'Título',
      body: 'Cuerpo',
    })
    i18n.global.locale.value = 'en'
    const en = formatInboxItem(
      inboxItem({ kind: 'import_done', params: { ...params, replaced: 0 } }),
      t,
      'en',
      'Europe/Madrid'
    )
    expect(en.title).toBe('Import: 44 activities created')
    expect(en.body).toMatch(/^120 reminders scheduled\. First send: 30 Nov/)
  })

  it('lleva a la revisión del job y activa su gira', async () => {
    const item = inboxItem({ kind: 'import_done', params })
    expect(inboxTargetLocation(item)).toEqual({ name: 'tour-import', params: { jobUuid: 'J1' } })
    expect(inboxTargetLocation(inboxItem({ kind: 'import_done', params: {} }))).toBeNull()
    const router = { push: vi.fn().mockResolvedValue(undefined) }
    const tours = { setActiveTourByUuid: vi.fn(() => true) }
    expect(await goToInboxTarget(item, router, tours)).toBe(true)
    expect(tours.setActiveTourByUuid).toHaveBeenCalledWith('T1')
    expect(isNoticeTarget(item)).toBe(false)
  })
})

describe('import_pending, ical_sync_failed e import_done con canceladas (F3)', () => {
  const pending = {
    job_uuid: 'J9',
    calendar: 'Gira 2027 (iCloud)',
    new: 3,
    changed: 1,
    cancelled: 1,
    source: 'ical',
  }

  it('import_pending: título con el total y cuerpo con los recuentos; lleva a la revisión', async () => {
    const item = inboxItem({ kind: 'import_pending', params: pending })
    expect(formatInboxItem(item, t)).toEqual({
      title: 'Cambios en Gira 2027 (iCloud): 5 por revisar',
      body: '3 nuevas · 1 cambiada · 1 cancelada',
    })
    // Solo los recuentos mayores que 0 (como el backend), con plural.
    expect(fmt({ kind: 'import_pending', params: { ...pending, new: 1, changed: 0 } }).body).toBe(
      '1 nueva · 1 cancelada'
    )
    expect(
      fmt({ kind: 'import_pending', params: { ...pending, new: 0, changed: 2, cancelled: 0 } }).body
    ).toBe('2 cambiadas')
    // Todo a 0: la copia del backend.
    expect(
      fmt({ kind: 'import_pending', params: { ...pending, new: 0, changed: 0, cancelled: 0 } }).body
    ).toBe('Cuerpo')
    expect(inboxTargetLocation(item)).toEqual({ name: 'tour-import', params: { jobUuid: 'J9' } })
    const router = { push: vi.fn().mockResolvedValue(undefined) }
    const tours = { setActiveTourByUuid: vi.fn(() => true) }
    expect(await goToInboxTarget(item, router, tours)).toBe(true)
    expect(router.push).toHaveBeenCalledWith({ name: 'tour-import', params: { jobUuid: 'J9' } })
    // Activa la gira del ítem (el backend manda `target.type="none"` sin gira).
    const noTarget = inboxItem({
      kind: 'import_pending',
      params: pending,
      tour: { uuid: 'T7', name: 'Gira Sur' },
      target: { type: 'none', tour_uuid: null, activity_uuid: null, conflict_uuid: null },
    })
    await goToInboxTarget(noTarget, router, tours)
    expect(tours.setActiveTourByUuid).toHaveBeenLastCalledWith('T7')
    // Sin nombre de calendario: "tu calendario"; sin recuentos: la copia del backend.
    expect(fmt({ kind: 'import_pending', params: { ...pending, calendar: '' } }).title).toBe(
      'Cambios en tu calendario: 5 por revisar'
    )
    expect(fmt({ kind: 'import_pending', params: { job_uuid: 'J9' } })).toEqual({
      title: 'Título',
      body: 'Cuerpo',
    })
    expect(inboxTargetLocation(inboxItem({ kind: 'import_pending', params: {} }))).toBeNull()
    i18n.global.locale.value = 'en'
    expect(formatInboxItem(item, t).title).toBe('Changes in Gira 2027 (iCloud): 5 to review')
  })

  it('ical_sync_failed: motivo traducido (nunca el código) y destino Ajustes › Calendarios', () => {
    const item = inboxItem({
      kind: 'ical_sync_failed',
      params: { subscription_uuid: 'S1', calendar: 'Gira 2027', error_code: 'http_404' },
    })
    const text = formatInboxItem(item, t)
    expect(text.title).toBe('No podemos leer el calendario Gira 2027')
    expect(text.body).toBe(
      'El calendario ya no está publicado o la dirección ha cambiado. Hemos pausado la sincronización tras varios intentos; puedes reanudarla en Ajustes › Calendarios.'
    )
    expect(
      fmt({ kind: 'ical_sync_failed', params: { subscription_uuid: 'S1', calendar: '', error_code: 'http_503' } })
    ).toEqual({
      title: 'No podemos leer tu calendario',
      body: 'No hemos podido conectar con el calendario. Hemos pausado la sincronización tras varios intentos; puedes reanudarla en Ajustes › Calendarios.',
    })
    expect(text.body).not.toContain('http_404')
    expect(inboxTargetLocation(item)).toEqual({ path: '/settings', query: { tab: 'calendars' } })
    const unknown = formatInboxItem(
      inboxItem({ kind: 'ical_sync_failed', params: { calendar: 'X', error_code: 'raro' } }),
      t
    )
    expect(unknown.body).toMatch(/^No se ha podido completar\. Inténtalo de nuevo\. Hemos pausado/)
    expect(fmt({ kind: 'ical_sync_failed', params: {} })).toEqual({ title: 'Título', body: 'Cuerpo' })
  })

  it('F5a: ical_sync_failed con owner_not_admin: texto propio con la gira y destino Calendarios', () => {
    const item = inboxItem({
      kind: 'ical_sync_failed',
      tour: { uuid: 'T1', name: 'Gira 2027' },
      params: { subscription_uuid: 'S1', calendar: 'Promotor', error_code: 'owner_not_admin' },
    })
    expect(formatInboxItem(item, t)).toEqual({
      title: 'Un calendario de Gira 2027 se ha pausado: quien lo añadió ya no es administrador',
      body: 'Otro administrador de la gira puede hacerse responsable en Ajustes › Calendarios y hojas.',
    })
    expect(inboxTargetLocation(item)).toEqual({ path: '/settings', query: { tab: 'calendars' } })
    expect(
      fmt({ kind: 'ical_sync_failed', tour: null, params: { error_code: 'owner_not_admin' } }).title
    ).toBe('Un calendario se ha pausado: quien lo añadió ya no es administrador')
    i18n.global.locale.value = 'en'
    expect(formatInboxItem(item, t).title).toBe(
      'A calendar in Gira 2027 was paused: whoever added it is no longer an admin'
    )
  })

  it('F4: import_pending de una hoja (source=gsheet): textos de hoja y "ya no están"', async () => {
    const sheetParams = {
      job_uuid: 'J7',
      calendar: 'Gira 2027',
      new: 3,
      changed: 0,
      cancelled: 2,
      source: 'gsheet',
      subscription_uuid: 'G1',
    }
    const item = inboxItem({ kind: 'import_pending', params: sheetParams })
    expect(formatInboxItem(item, t)).toEqual({
      title: 'Cambios en la hoja Gira 2027: 5 por revisar',
      body: '3 nuevas · 2 ya no están',
    })
    expect(fmt({ kind: 'import_pending', params: { ...sheetParams, calendar: '' } }).title).toBe(
      'Cambios en tu hoja: 5 por revisar'
    )
    expect(
      fmt({ kind: 'import_pending', params: { ...sheetParams, new: 0, changed: 0, cancelled: 1 } })
        .body
    ).toBe('1 ya no está')
    expect(inboxTargetLocation(item)).toEqual({ name: 'tour-import', params: { jobUuid: 'J7' } })
    i18n.global.locale.value = 'en'
    expect(formatInboxItem(item, t)).toEqual({
      title: 'Changes in sheet Gira 2027: 5 to review',
      body: '3 new · 2 gone',
    })
  })

  it('F4: sheet_sync_failed: motivo traducido y destino Ajustes › Calendarios y hojas', async () => {
    const item = inboxItem({
      kind: 'sheet_sync_failed',
      params: { subscription_uuid: 'G1', sheet: 'Gira 2027', error_code: 'no_access' },
    })
    const text = formatInboxItem(item, t)
    expect(text.title).toBe('No podemos leer la hoja Gira 2027')
    expect(text.body).toBe(
      'Ya no podemos leer la hoja: vuelve a elegirla en el selector. Hemos pausado la lectura. Revisa la vinculación en Ajustes › Calendarios y hojas.'
    )
    expect(text.body).not.toContain('no_access')
    const unnamed = fmt({
      kind: 'sheet_sync_failed',
      params: { subscription_uuid: 'G1', sheet: '', error_code: 'raro' },
    })
    expect(unnamed.title).toBe('No podemos leer una hoja de Google')
    expect(unnamed.body).toMatch(/^No hemos podido leer la hoja\. Hemos pausado la lectura\./)
    expect(fmt({ kind: 'sheet_sync_failed', params: {} })).toEqual({ title: 'Título', body: 'Cuerpo' })
    expect(inboxTargetLocation(item)).toEqual({ path: '/settings', query: { tab: 'calendars' } })
    const router = { push: vi.fn().mockResolvedValue(undefined) }
    const tours = { setActiveTourByUuid: vi.fn(() => true) }
    expect(await goToInboxTarget(item, router, tours)).toBe(true)
    expect(router.push).toHaveBeenCalledWith({ path: '/settings', query: { tab: 'calendars' } })
  })

  it('import_done con params.cancelled añade las canceladas al título', () => {
    const params = {
      job_uuid: 'J1',
      created: 2,
      replaced: 0,
      cancelled: 3,
      reminders: 0,
      first_send_at: '',
      paused: false,
    }
    expect(formatInboxItem(inboxItem({ kind: 'import_done', params }), t).title).toBe(
      'Importación: 2 actividades creadas · 3 canceladas'
    )
    expect(
      formatInboxItem(inboxItem({ kind: 'import_done', params: { ...params, cancelled: 0 } }), t).title
    ).toBe('Importación: 2 actividades creadas')
    // Solo canceladas: el título las cuenta a ellas.
    expect(
      formatInboxItem(
        inboxItem({ kind: 'import_done', params: { ...params, created: 0, cancelled: 1 } }),
        t
      ).title
    ).toBe('Importación: 1 actividad cancelada')
    // Plural también en el añadido: "· 1 cancelada".
    expect(
      formatInboxItem(
        inboxItem({ kind: 'import_done', params: { ...params, cancelled: 1 } }),
        t
      ).title
    ).toBe('Importación: 2 actividades creadas · 1 cancelada')
  })
})

describe('Google Calendar vinculado (F5b-1)', () => {
  it('import_pending con source=google: título de Google con plural y destino la revisión', () => {
    const params = {
      job_uuid: 'J5',
      calendar: 'Personal',
      new: 2,
      changed: 1,
      cancelled: 0,
      source: 'google',
    }
    const item = inboxItem({ kind: 'import_pending', params })
    expect(formatInboxItem(item, t).title).toBe(
      'Hay 3 cambios de Google Calendar por revisar en Personal'
    )
    expect(fmt({ kind: 'import_pending', params: { ...params, new: 1, changed: 0 } }).title).toBe(
      'Hay 1 cambio de Google Calendar por revisar en Personal'
    )
    expect(inboxTargetLocation(item)).toEqual({ name: 'tour-import', params: { jobUuid: 'J5' } })
    i18n.global.locale.value = 'en'
    expect(formatInboxItem(item, t).title).toBe('3 Google Calendar changes to review in Personal')
  })

  it('ical_sync_failed con google_access_lost y google_calendar_gone: textos propios', () => {
    const lost = inboxItem({
      kind: 'ical_sync_failed',
      tour: { uuid: 'T1', name: 'Gira 2027' },
      params: { subscription_uuid: 'L1', calendar: 'Personal', error_code: 'google_access_lost' },
    })
    expect(formatInboxItem(lost, t)).toEqual({
      title: 'Un Google Calendar de Gira 2027 se ha pausado: hay que volver a conectar Google',
      body: 'Revisa la vinculación en Ajustes › Calendarios y hojas.',
    })
    expect(inboxTargetLocation(lost)).toEqual({ path: '/settings', query: { tab: 'calendars' } })
    expect(
      fmt({
        kind: 'ical_sync_failed',
        tour: null,
        params: { subscription_uuid: 'L1', error_code: 'google_calendar_gone' },
      }).title
    ).toBe('Un Google Calendar se ha pausado: el calendario ya no está disponible')
    i18n.global.locale.value = 'en'
    expect(formatInboxItem(lost, t).title).toBe(
      'A Google Calendar in Gira 2027 was paused: Google needs to be reconnected'
    )
  })
})

describe('plan_limit del plan Custom anual', () => {
  it('custom_renewal_due sin gira: días y fecha', () => {
    const item = fmt({
      kind: 'plan_limit',
      tour: null,
      params: {
        reason: 'custom_renewal_due',
        scope: 'custom_pool',
        days_left: 7,
        valid_until: '2027-12-02T12:00:00Z',
      },
    })
    expect(item).toEqual({
      title: 'Tu plan Custom vence en 7 días',
      body: 'Renuévalo antes del 2 de diciembre de 2027 para seguir enviando WhatsApp en tus giras.',
    })
    i18n.global.locale.value = 'en'
    expect(
      formatInboxItem(
        inboxItem({
          kind: 'plan_limit',
          tour: null,
          params: { reason: 'custom_renewal_due', days_left: 30, valid_until: '2027-12-02T12:00:00Z' },
        }),
        t,
        'en'
      )
    ).toEqual({
      title: 'Your Custom plan expires in 30 days',
      body: 'Renew it before 2 December 2027 to keep sending WhatsApp messages on your tours.',
    })
  })

  it('custom_expired sin gira y sin fecha', () => {
    const item = fmt({
      kind: 'plan_limit',
      tour: null,
      params: { reason: 'custom_expired', valid_until: '2027-12-02T12:00:00Z' },
    })
    expect(item.title).toBe('Tu plan Custom ha vencido')
    expect(item.body).toBe(
      'Desde el 2 de diciembre de 2027 tus giras Custom no envían WhatsApp. Los recordatorios siguen por email y por la app. Renuévalo en Configuración › Suscripción.'
    )
    expect(
      fmt({ kind: 'plan_limit', tour: null, params: { reason: 'custom_expired' } }).body
    ).not.toContain('{date}')
  })

  it('custom_no_pool: pendiente de pago con la gira', () => {
    const item = fmt({
      kind: 'plan_limit',
      params: { reason: 'custom_no_pool', pool_state: 'pending_payment' },
    })
    expect(item.title).toBe('Tu plan Custom está pendiente de pago')
    expect(item.body).toContain('La gira Gira Norte usa el plan Custom')
  })

  it('cupo del periodo (scope=custom_pool): aviso y agotado', () => {
    const params = {
      scope: 'custom_pool',
      used: 800,
      limit: 1000,
      plan_name: 'Custom',
      valid_until: '2027-12-02T12:00:00Z',
      tour_name: 'Gira Sur',
    }
    expect(fmt({ kind: 'plan_limit', tour: null, params: { ...params, percentage: 80 } })).toEqual({
      title: 'Has usado el 80 % del cupo de tu plan Custom',
      body: 'Tus giras Custom llevan 800 de 1000 WhatsApp del periodo. El cupo es compartido entre todas ellas. El periodo vence el 2 de diciembre de 2027.',
    })
    const reached = fmt({
      kind: 'plan_limit',
      tour: null,
      params: { ...params, percentage: 100, used: 1000, automatic_degraded: true },
    })
    expect(reached.title).toBe('Has agotado el cupo de WhatsApp de tu plan Custom')
    expect(reached.body).toContain('hasta que amplíes el cupo o empiece el siguiente periodo')
    expect(reached.body).not.toContain('cambies de plan')
  })

  it('target plan lleva a Configuración aunque no haya gira', () => {
    const item = inboxItem({
      kind: 'plan_limit',
      tour: null,
      params: { reason: 'custom_expired' },
      target: { type: 'plan', tour_uuid: null, activity_uuid: null, conflict_uuid: null },
    })
    expect(inboxTargetLocation(item)).toEqual({ path: '/settings', query: { tab: 'subscription' } })
  })
})

describe('formatInboxItem › plantillas v2 (F3)', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'es'
  })

  it('whatsapp_inbound_abuse con params: teléfono enmascarado, recuento, contactos y giras', () => {
    const out = formatInboxItem(
      inboxItem({
        kind: 'whatsapp_inbound_abuse',
        tour: null,
        params: {
          phone: '+34 6** *** *12',
          count: 42,
          window_minutes: 60,
          contacts: ['Ana'],
          tours: ['Gira Norte', 'Gira Sur'],
        },
      }),
      i18n.global.t
    )
    expect(out.title).toBe('Muchos mensajes entrantes de WhatsApp desde +34 6** *** *12')
    expect(out.body).toBe(
      '42 mensajes en la última hora. Contacto: Ana. Giras: Gira Norte, Gira Sur.'
    )
  })

  it('whatsapp_inbound_abuse sin params: copia del backend', () => {
    const out = formatInboxItem(
      inboxItem({ kind: 'whatsapp_inbound_abuse', title: 'Respaldo', body: 'Cuerpo', params: {} }),
      i18n.global.t
    )
    expect(out).toEqual({ title: 'Respaldo', body: 'Cuerpo' })
  })

  it('twilio_usage_alert (Super Admin): importes en USD y texto de entrantes', () => {
    const out = formatInboxItem(
      inboxItem({
        kind: 'twilio_usage_alert',
        tour: null,
        params: {
          category: 'channels-messaging-inbound',
          trigger_value: '10',
          current_value: '10.42',
          currency: 'USD',
        },
      }),
      i18n.global.t
    )
    expect(out.title).toBe('Alerta de gasto en Twilio')
    expect(out.body).toBe(
      'Los mensajes entrantes de WhatsApp de este mes han superado 10 USD (valor actual: 10.42 USD).'
    )
  })

  it('twilio_usage_alert sin valores: copia del backend', () => {
    const out = formatInboxItem(
      inboxItem({ kind: 'twilio_usage_alert', title: 'T', body: 'B', params: {} }),
      i18n.global.t
    )
    expect(out).toEqual({ title: 'T', body: 'B' })
  })
})

describe('formatInboxItem › unconfirmed_before_start (plantillas v2 F7)', () => {
  const base = {
    activity_uuid: 'A1',
    activity_title: 'Prueba de sonido',
    start_at: '2026-12-20T20:30:00Z',
    timezone: 'Europe/Madrid',
    missing: 3,
    total: 8,
    names: 'Ana, Luis, Marta',
    more: 0,
    scope: 'attendees',
  }
  const item = (params: InboxItem['params'], extra: Parameters<typeof inboxItem>[0] = {}) =>
    inboxItem({
      kind: 'unconfirmed_before_start',
      severity: 'warning',
      title: 'Respaldo',
      body: 'Cuerpo del backend',
      params,
      target: { type: 'activity', tour_uuid: 'T1', activity_uuid: 'A1', conflict_uuid: null },
      ...extra,
    })

  beforeEach(() => {
    i18n.global.locale.value = 'es'
  })

  it('hora en la zona de params.timezone, no en la del navegador', () => {
    expect(formatInboxItem(item(base), t).body).toBe(
      'Empieza a las 21:30H. Sin confirmar: Ana, Luis, Marta.'
    )
    expect(
      formatInboxItem(item({ ...base, timezone: 'America/Mexico_City' }), t).body
    ).toBe('Empieza a las 14:30H. Sin confirmar: Ana, Luis, Marta.')
  })

  it('título en singular y plural', () => {
    expect(formatInboxItem(item({ ...base, missing: 1 }), t).title).toBe(
      'Prueba de sonido: falta 1 por confirmar'
    )
    expect(formatInboxItem(item(base), t).title).toBe('Prueba de sonido: faltan 3 por confirmar')
  })

  it('cuerpo con más nombres y sin nombres', () => {
    expect(
      formatInboxItem(item({ ...base, missing: 7, names: 'A, B, C, D, E', more: 2 }), t).body
    ).toBe('Empieza a las 21:30H. Sin confirmar: A, B, C, D, E y 2 más.')
    expect(formatInboxItem(item({ ...base, names: '' }), t).body).toBe(
      'Empieza a las 21:30H. 3 de 8 personas no han confirmado.'
    )
  })

  it('zona vacía o inválida: cuerpo del backend; sin missing: copia del backend', () => {
    expect(formatInboxItem(item({ ...base, timezone: '' }), t)).toEqual({
      title: 'Prueba de sonido: faltan 3 por confirmar',
      body: 'Cuerpo del backend',
    })
    expect(formatInboxItem(item({ ...base, timezone: 'Marte/Olimpo' }), t).body).toBe(
      'Cuerpo del backend'
    )
    const noMissing: InboxItem['params'] = { ...base }
    delete noMissing.missing
    expect(formatInboxItem(item(noMissing), t)).toEqual({
      title: 'Respaldo',
      body: 'Cuerpo del backend',
    })
  })

  it('sin título de actividad: «Una actividad»', () => {
    expect(formatInboxItem(item({ ...base, activity_title: '' }), t).title).toBe(
      'Una actividad: faltan 3 por confirmar'
    )
  })

  it('lleva a la actividad', () => {
    expect(inboxTargetLocation(item(base))).toEqual({
      path: '/events',
      query: { activity: 'A1' },
    })
  })

  it('en inglés', () => {
    i18n.global.locale.value = 'en'
    expect(formatInboxItem(item({ ...base, missing: 1 }), t, 'en').title).toBe(
      "Prueba de sonido: 1 person hasn't confirmed"
    )
    expect(formatInboxItem(item(base), t, 'en')).toEqual({
      title: "Prueba de sonido: 3 people haven't confirmed",
      body: 'Starts at 21:30H. Not confirmed: Ana, Luis, Marta.',
    })
    expect(formatInboxItem(item({ ...base, names: 'A', more: 4 }), t, 'en').body).toBe(
      'Starts at 21:30H. Not confirmed: A and 4 more.'
    )
    expect(
      formatInboxItem(item({ ...base, names: '', activity_title: '' }), t, 'en')
    ).toEqual({
      title: "An activity: 3 people haven't confirmed",
      body: "Starts at 21:30H. 3 of 8 people haven't confirmed.",
    })
  })
})

describe('tm_approval_degraded (conector C3)', () => {
  const item = (extra: Parameters<typeof inboxItem>[0] = {}) =>
    inboxItem({
      kind: 'tm_approval_degraded',
      severity: 'warning',
      title: 'Respaldo',
      body: 'Cuerpo del backend',
      params: { tour_uuid: 'T7' },
      tour: { uuid: 'T7', name: 'Gira Sur' },
      target: { type: 'none', tour_uuid: '', activity_uuid: null, conflict_uuid: null },
      ...extra,
    })

  it('texto propio en es y en', () => {
    expect(formatInboxItem(item(), t).title).toBe('Aprobación por WhatsApp sin aprobador')
    expect(formatInboxItem(item(), t).body).toContain('Elige otro aprobador en la configuración')
    i18n.global.locale.value = 'en'
    expect(formatInboxItem(item(), t).title).toBe('WhatsApp approval without an approver')
  })

  it('lleva a la configuración de la gira y activa su gira', async () => {
    expect(inboxTargetLocation(item())).toEqual({ path: '/tour', query: { edit: '1' } })
    const router = { push: vi.fn().mockResolvedValue(undefined) }
    const tours = { setActiveTourByUuid: vi.fn(() => true) }
    expect(await goToInboxTarget(item(), router, tours)).toBe(true)
    expect(tours.setActiveTourByUuid).toHaveBeenCalledWith('T7')
    expect(router.push).toHaveBeenCalledWith({ path: '/tour', query: { edit: '1' } })
  })
})
