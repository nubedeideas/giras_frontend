import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { ApiError } from '@/utils/apiClient'
import { tmAction, tmActionDetail, tmError } from '@/test/tmActions'
import { linkResultMessage } from './tmActionLink'
import {
  ciriumChannel,
  ciriumHeadline,
  closeReasonKey,
  tmActionBadgeLabel,
  tmActionCountdown,
  tmActionErrorMessage,
  tmActionNoticesLine,
  tmActionResultLine,
  tmActionStatusLine,
  tmActionViaLabel,
} from './tmActions'

// Un it que cambia a inglés y falla a mitad no debe dejar el idioma para los siguientes
afterEach(() => {
  i18n.global.locale.value = 'es'
})

// Helpers puros de la hoja del lote y del historial (spec 2026-12-19-conector §7.3, C3). Las horas
// salen en la zona de la acción (Europe/Madrid, UTC+1 en diciembre), no en la del runner.

const t = i18n.global.t as unknown as (
  key: string,
  named?: Record<string, unknown>,
  plural?: number
) => string

describe('tmActionCountdown', () => {
  it('pendiente con ejecución automática: hora límite en la zona de la acción', () => {
    expect(tmActionCountdown(tmAction())).toEqual({ key: 'tmActions.autoAt', time: '18:40H' })
  })

  it('en pausa: la hora límite segura', () => {
    expect(tmActionCountdown(tmAction({ paused: true }))).toEqual({
      key: 'tmActions.paused',
      time: '13:45H',
    })
  })

  it('usa `timezone` antes que `tour_timezone`', () => {
    expect(
      tmActionCountdown(tmAction({ timezone: 'America/Mexico_City', tour_timezone: 'Europe/Madrid' }))
    ).toEqual({ key: 'tmActions.autoAt', time: '11:40H' })
  })

  it('sin ejecución automática: «Puedes hacerlo hasta…»', () => {
    expect(tmActionCountdown(tmAction({ auto_execute: false }))).toEqual({
      key: 'tmActions.until',
      time: '18:40H',
    })
  })

  it('resuelta o sin hora: nada', () => {
    expect(tmActionCountdown(tmAction({ status: 'executed' }))).toBeNull()
    expect(tmActionCountdown(tmAction({ deadline_at: null }))).toBeNull()
  })
})

describe('tmActionStatusLine', () => {
  const resolved = { resolved_at: '2099-12-11T17:22:00Z' }

  it('pendiente: vacío', () => {
    expect(tmActionStatusLine(tmAction(), t)).toBe('')
  })

  it('aprobada por cada vía, con la hora', () => {
    const line = (via: 'whatsapp' | 'email_link' | 'app') =>
      tmActionStatusLine(tmAction({ status: 'executed', resolved_via: via, ...resolved }), t)
    expect(line('whatsapp')).toBe('Aprobado por WhatsApp a las 18:22H')
    expect(line('email_link')).toBe('Aprobado desde el email a las 18:22H')
    expect(line('app')).toBe('Aprobado en la app a las 18:22H')
  })

  it('enviada sola a la hora límite', () => {
    expect(
      tmActionStatusLine(
        tmAction({ status: 'auto_executed', resolved_via: 'auto', ...resolved }),
        t
      )
    ).toBe('Enviado solo a la hora límite (18:22H)')
  })

  it('sin margen (mensaje informativo)', () => {
    expect(
      tmActionStatusLine(
        tmAction({ status: 'executed', delivery: 'whatsapp_info', resolved_via: 'auto', ...resolved }),
        t
      )
    ).toBe('Enviado al momento: no había margen para esperar')
  })

  it('cerradas: sustituida, no vigente, caducada, resuelta en la app', () => {
    expect(tmActionStatusLine(tmAction({ status: 'superseded' }), t)).toBe(
      'Sustituido por un aviso más reciente'
    )
    expect(tmActionStatusLine(tmAction({ status: 'rejected_stale' }), t)).toBe('Ya no vigente')
    expect(tmActionStatusLine(tmAction({ status: 'expired' }), t)).toBe('Caducado')
    expect(tmActionStatusLine(tmAction({ status: 'dismissed' }), t)).toBe('Resuelto en la app')
  })

  it('el `close_reason` manda sobre el estado (sin cupo)', () => {
    expect(
      tmActionStatusLine(tmAction({ status: 'dismissed', close_reason: 'plan_limit_reached' }), t)
    ).toBe('No se ha enviado: la gira no tiene cupo de WhatsApp disponible')
  })

  it('«faltan por confirmar» reutiliza los textos del enlace', () => {
    expect(
      tmActionStatusLine(
        tmAction({ type: 'resend_unconfirmed', status: 'dismissed', close_reason: 'all_confirmed' }),
        t
      )
    ).toBe('Ya no hace falta: han confirmado todos')
  })
})

describe('closeReasonKey', () => {
  it('motivo desconocido o vacío: null', () => {
    expect(closeReasonKey('approve_change_batch', 'otro')).toBeNull()
    expect(closeReasonKey('approve_change_batch', null)).toBeNull()
  })
})

describe('tmActionResultLine', () => {
  it('solo cantidades mayores que 0, con plurales', () => {
    expect(
      tmActionResultLine(
        tmAction({ result: { notices_sent: 6, notices_failed: 1, email_fallback: 0, reminders_sent: 1 } }),
        t
      )
    ).toBe('6 avisos enviados · 1 sin entregar · 1 recordatorio enviado')
  })

  it('«faltan por confirmar»: reenvíos y motivo', () => {
    expect(
      tmActionResultLine(
        tmAction({
          type: 'resend_unconfirmed',
          result: { reminders_sent: 0, reminders_reason: 'plan_limit_reached' },
        }),
        t
      )
    ).toBe('No se ha reenviado: la gira no tiene cupo de WhatsApp disponible')
    expect(
      tmActionResultLine(tmAction({ type: 'resend_unconfirmed', result: { reminders_sent: 3 } }), t)
    ).toBe('Reenviado a 3 personas')
  })

  it('sin resultado: vacío', () => {
    expect(tmActionResultLine(tmAction(), t)).toBe('')
  })

  it('avisos incluidos en el recordatorio (notices_merged), solo si > 0', () => {
    expect(
      tmActionResultLine(tmAction({ result: { notices_sent: 3, notices_merged: 2 } }), t)
    ).toBe('3 avisos enviados · 2 incluidos en el recordatorio')
    expect(tmActionResultLine(tmAction({ result: { notices_merged: 1 } }), t)).toBe(
      '1 incluido en el recordatorio'
    )
    expect(tmActionResultLine(tmAction({ result: { notices_sent: 1, notices_merged: 0 } }), t)).toBe(
      '1 aviso enviado'
    )
  })
})

describe('etiquetas', () => {
  it('badge y vía', () => {
    expect(tmActionBadgeLabel('auto_executed', t)).toBe('Enviado solo')
    expect(tmActionBadgeLabel('estado_nuevo', t)).toBe('Cerrado')
    expect(tmActionViaLabel('whatsapp', t)).toBe('Por WhatsApp')
    expect(tmActionViaLabel(null, t)).toBe('')
  })
})

describe('tmActionErrorMessage', () => {
  it('action_stale', () => {
    const e = new ApiError(409, tmError(409, { code: ['action_stale'] }))
    expect(tmActionErrorMessage(e, t, 'tmActions.errors.approve')).toBe(
      'El lote ha cambiado. Revisa el resumen actualizado.'
    )
  })

  it('action_not_pending con close_reason (lista) → motivo; sin él → no pendiente', () => {
    const withReason = new ApiError(
      409,
      tmError(409, {
        code: ['action_not_pending'],
        status: ['dismissed'],
        close_reason: ['plan_limit_reached'],
      })
    )
    expect(tmActionErrorMessage(withReason, t, 'tmActions.errors.approve')).toBe(
      'No se ha enviado: la gira no tiene cupo de WhatsApp disponible'
    )
    const bare = new ApiError(409, tmError(409, { code: ['action_not_pending'], status: ['executed'] }))
    expect(tmActionErrorMessage(bare, t, 'tmActions.errors.approve')).toBe(
      'Esta acción ya no está pendiente.'
    )
  })

  it('tm_only, 404, 429 y 400 sin código: nunca el texto del backend', () => {
    expect(
      tmActionErrorMessage(new ApiError(403, tmError(403, { code: ['tm_only'] })), t, 'tmActions.errors.approve')
    ).toBe(t('errors.tm_only'))
    expect(tmActionErrorMessage(new ApiError(404, {}), t, 'tmActions.errors.approve')).toBe(
      'Esta acción ya no existe.'
    )
    expect(tmActionErrorMessage(new ApiError(429, {}), t, 'tmActions.errors.approve')).toBe(
      t('common.tooManyRequests')
    )
    expect(
      tmActionErrorMessage(
        new ApiError(400, { version: ['This field is required.'] }),
        t,
        'tmActions.errors.approve'
      )
    ).toBe('No se ha podido enviar. Inténtalo de nuevo.')
  })
})

describe('motivos de cierre de C3', () => {
  it.each([
    ['nothing_held', 'No quedaba nada por enviar'],
    ['mode_changed', 'Se cambió el modo de avisos de la gira'],
    [
      'connector_disabled',
      'El conector de WhatsApp está apagado: los avisos se enviaron como en el modo automático',
    ],
    ['no_recipient', 'Quien debía aprobarlo ya no es TM; se pedirá al aprobador actual'],
    ['approver_lost', 'Quien aprobaba ya no es TM de la gira'],
  ] as const)('%s en la hoja y en el enlace', (reason, text) => {
    expect(tmActionStatusLine(tmAction({ status: 'dismissed', close_reason: reason }), t)).toBe(text)
    const msg = linkResultMessage({
      purpose: 'review',
      type: 'approve_change_batch',
      action_uuid: 'TA1',
      tour_uuid: 'T1',
      tour_name: 'Gira',
      status: 'dismissed',
      deadline_at: null,
      tour_timezone: 'Europe/Madrid',
      headline: '',
      close_reason: reason,
      resolved_at: null,
    })
    expect(msg && t(msg.key, msg.params)).toBe(text)
  })

  it('historial: `dismissed` con no_recipient no dice «Resuelto en la app»', () => {
    const line = tmActionStatusLine(
      tmAction({ status: 'dismissed', close_reason: 'no_recipient' }),
      t
    )
    expect(line).not.toBe('Resuelto en la app')
    expect(closeReasonKey('approve_change_batch', 'approver_lost')).toBe(
      'tmActions.closeReason.approverLost'
    )
  })

  it('«faltan por confirmar» con el conector apagado', () => {
    expect(
      tmActionStatusLine(
        tmAction({ type: 'resend_unconfirmed', status: 'expired', close_reason: 'connector_disabled' }),
        t
      )
    ).toBe('El conector de WhatsApp está apagado: no se ha reenviado el aviso')
  })

  it('409 action_not_pending con close_reason vacío ([]): «ya no está pendiente»', () => {
    const e = new ApiError(
      409,
      tmError(409, { code: ['action_not_pending'], status: ['dismissed'], close_reason: [] })
    )
    expect(tmActionErrorMessage(e, t, 'tmActions.errors.approve')).toBe(
      'Esta acción ya no está pendiente.'
    )
  })
})

describe('tmActionNoticesLine', () => {
  it('avisos (counts.notices) y mensajes por canal, sin mezclar unidades', () => {
    const d = tmActionDetail({ counts: { notices: 7 } })
    d.summary.notices = { count: 5, by_channel: { whatsapp: 4, email: 1, in_app: 0 } }
    expect(tmActionNoticesLine(d, t)).toBe('7 avisos de cambio · se enviarán en 4 WhatsApp y 1 email')
  })

  it('ya enviada sin cifras reales: tiempo neutro, nunca «se enviaron»', () => {
    const d = tmActionDetail({ status: 'executed', counts: { notices: 5 }, result: {} })
    d.summary.notices = { count: 5, by_channel: { whatsapp: 4, email: 1, in_app: 0 } }
    expect(tmActionNoticesLine(d, t)).toBe('5 avisos de cambio · en 4 WhatsApp y 1 email')
    const auto = tmActionDetail({ status: 'auto_executed', counts: { notices: 5 } })
    auto.summary.notices = { count: 5, by_channel: { whatsapp: 4, email: 1, in_app: 0 } }
    auto.result = { notices_sent: 0, reminders_sent: 2 }
    expect(tmActionNoticesLine(auto, t)).not.toContain('se enviaron')
  })

  it('ya enviada con cifras reales: pasado; tres canales con coma e «y»', () => {
    const d = tmActionDetail({ status: 'executed', counts: { notices: 1 }, result: { notices_sent: 4 } })
    d.summary.notices = { count: 3, by_channel: { whatsapp: 1, email: 2, in_app: 1 } }
    expect(tmActionNoticesLine(d, t)).toBe(
      '1 aviso de cambio · se enviaron en 1 WhatsApp, 2 emails y 1 mensaje en la app'
    )
  })

  it('sin desglose: solo los avisos; nada: vacío', () => {
    const d = tmActionDetail({ counts: { notices: 2 } })
    d.summary = {}
    expect(tmActionNoticesLine(d, t)).toBe('2 avisos de cambio')
    expect(tmActionNoticesLine(tmActionDetail({ counts: {}, summary: {} }), t)).toBe('')
  })

  it('en inglés', () => {
    i18n.global.locale.value = 'en'
    try {
      const d = tmActionDetail({ counts: { notices: 7 } })
      d.summary.notices = { count: 5, by_channel: { whatsapp: 4, email: 1, in_app: 0 } }
      expect(tmActionNoticesLine(d, t)).toBe(
        '7 change notices · will go out in 4 WhatsApps and 1 email'
      )
    } finally {
      i18n.global.locale.value = 'es'
    }
  })
})

describe('Cirium (C4)', () => {
  const cirium = (overrides: Parameters<typeof tmAction>[0] = {}) =>
    tmAction({ type: 'cirium_flight_notice', ...overrides })

  it('closeReasonKey usa el mapa de Cirium', () => {
    expect(closeReasonKey('cirium_flight_notice', 'flight_departed')).toBe(
      'tmActions.link.cirium.flightDeparted'
    )
    expect(closeReasonKey('cirium_flight_notice', 'notice_sent')).toBe(
      'tmActions.link.cirium.noticeSent'
    )
    expect(closeReasonKey('cirium_flight_notice', 'mode_changed')).toBe(
      'tmActions.closeReason.modeChanged'
    )
    // En otro tipo, un motivo de Cirium no rompe: texto neutro.
    expect(closeReasonKey('approve_change_batch', 'flight_departed')).toBe('tmActions.status.stale')
  })

  it('línea de resultado: personas avisadas y por email', () => {
    expect(
      tmActionResultLine(cirium({ result: { notices_sent: 6, email_fallback: 6 } }), t)
    ).toBe('Avisadas 6 personas del vuelo · 6 por email')
    expect(tmActionResultLine(cirium({ result: { notices_sent: 1 } }), t)).toBe(
      'Avisada 1 persona del vuelo'
    )
  })

  it('estado cerrado con motivo propio', () => {
    expect(
      tmActionStatusLine(
        cirium({ status: 'dismissed', close_reason: 'no_longer_applies', resolved_at: null }),
        t
      )
    ).toBe('El retraso ya no aplica: no se ha avisado a nadie')
  })
})

describe('ciriumHeadline y ciriumChannel (C4)', () => {
  const tr = i18n.global.t as unknown as (key: string, named?: Record<string, unknown>) => string

  it('compone el titular por tipo en ES y EN; headline como fallback', () => {
    i18n.global.locale.value = 'es'
    const base = { flight_number: 'IB3456', delay_minutes: 45, shift_minutes: 0 }
    expect(ciriumHeadline({ ...base, kind: 'delay' }, 'x', tr)).toBe('Vuelo IB3456 retrasado 45 min')
    expect(ciriumHeadline({ ...base, kind: 'early', shift_minutes: -20 }, 'x', tr)).toBe(
      'Vuelo IB3456 adelantado 20 min'
    )
    expect(ciriumHeadline({ ...base, kind: 'cancelled' }, 'x', tr)).toBe('Vuelo IB3456 cancelado')
    expect(ciriumHeadline({ kind: 'diverted', flight_number: '' }, 'x', tr)).toBe(
      'Vuelo sin número desviado'
    )
    expect(ciriumHeadline({ ...base, kind: 'gate' }, 'Del backend', tr)).toBe('Del backend')
    expect(ciriumHeadline(null, 'Del backend', tr)).toBe('Del backend')
    i18n.global.locale.value = 'en'
    expect(ciriumHeadline({ ...base, kind: 'delay' }, 'x', tr)).toBe('Flight IB3456 delayed 45 min')
    expect(ciriumHeadline({ ...base, kind: 'early', shift_minutes: -20 }, 'x', tr)).toBe(
      'Flight IB3456 early by 20 min'
    )
    i18n.global.locale.value = 'es'
  })

  it('ciriumChannel: la única clave con personas', () => {
    expect(ciriumChannel({ whatsapp: 6 })).toBe('whatsapp')
    expect(ciriumChannel({ whatsapp: 0, email: 6 })).toBe('email')
    expect(ciriumChannel({})).toBeNull()
    expect(ciriumChannel(undefined)).toBeNull()
  })
})
