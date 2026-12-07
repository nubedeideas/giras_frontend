import { describe, expect, it } from 'vitest'
import { ApiError } from '@/utils/apiClient'
import {
  accessErrorKey,
  apiErrorCodes,
  hasApiErrorCode,
  isCrewOnlyAccount,
  isDuplicatePhoneError,
  isPausedByAdminError,
  isPlanLimitError,
  isQuotaRetryPending,
  isQuotaUnavailableError,
  isTmOnly,
  notificationManageErrorKey,
  rejectedContactUuids,
  SCHEDULED_AFTER_ACTIVITY,
  TEMPLATE_CHANGE_CODES,
} from './notificationErrors'
import { isStaleNotice } from './notices'

describe('notificationErrors', () => {
  it('detecta el 409 paused_by_admin de resume-notifications', () => {
    const e = new ApiError(409, {
      success: false,
      error: {
        message: 'Esta gira la ha pausado el administrador',
        status_code: 409,
        details: { code: ['paused_by_admin'] },
      },
    })
    expect(isPausedByAdminError(e)).toBe(true)
    expect(isPausedByAdminError(new ApiError(409, { detail: 'otro' }))).toBe(false)
  })

  it('lee el código de la forma envuelta', () => {
    const e = new ApiError(403, {
      success: false,
      error: {
        message: 'Sin cupo',
        status_code: 403,
        details: { plan: ['Sin cupo'], code: ['plan_limit_reached'], usage: { used: 5 } },
      },
    })
    expect(isPlanLimitError(e)).toBe(true)
  })

  it('lee el código del 403 heredado de send y remind-unconfirmed', () => {
    const e = new ApiError(403, {
      error: 'Límite de notificaciones alcanzado',
      detail: 'Has usado 500 de 500',
      usage: { used: 500, limit: 500, remaining: 0 },
      details: { code: ['plan_limit_reached'] },
    })
    expect(isPlanLimitError(e)).toBe(true)
  })

  it('detecta scheduled_after_activity del PATCH', () => {
    const e = new ApiError(400, {
      success: false,
      error: {
        message: 'x',
        status_code: 400,
        details: { scheduled_for: ['Antes del inicio'], code: ['scheduled_after_activity'] },
      },
    })
    expect(hasApiErrorCode(e, SCHEDULED_AFTER_ACTIVITY)).toBe(true)
    expect(isPlanLimitError(e)).toBe(false)
  })

  it('reconoce el 503 plan_limit_unavailable de send', () => {
    const e = new ApiError(503, {
      success: false,
      error: {
        message: 'No se ha podido comprobar el cupo de WhatsApp.',
        status_code: 503,
        details: { plan: ['x'], code: ['plan_limit_unavailable'] },
      },
    })
    expect(isQuotaUnavailableError(e)).toBe(true)
    expect(isPlanLimitError(e)).toBe(false)
  })

  it('marca la notificación retenida por quota_error mientras está fallida o programada', () => {
    const metadata = { quota_error: 'plan_limit_unavailable', quota_retries: 5 }
    expect(isQuotaRetryPending({ status: 'failed', metadata })).toBe(true)
    expect(isQuotaRetryPending({ status: 'scheduled', metadata })).toBe(true)
    expect(isQuotaRetryPending({ status: 'sent', metadata })).toBe(false)
    expect(isQuotaRetryPending({ status: 'failed', metadata: {} })).toBe(false)
    expect(isQuotaRetryPending({ status: 'failed', metadata: null })).toBe(false)
  })

  it('sin código o sin ApiError devuelve vacío', () => {
    expect(apiErrorCodes(new ApiError(403, { detail: 'No' }))).toEqual([])
    expect(apiErrorCodes(new Error('x'))).toEqual([])
  })

  it('un 409 de cupo en avisos no se trata como aviso obsoleto (no se recarga)', () => {
    const wrapped = (code: string) =>
      new ApiError(409, {
        success: false,
        error: { message: 'x', status_code: 409, details: { channel: ['x'], code: [code] } },
      })
    expect(isStaleNotice(wrapped('plan_limit_reached'))).toBe(false)
    expect(isStaleNotice(wrapped('notice_not_pending'))).toBe(true)
  })
})

describe('isDuplicatePhoneError', () => {
  it('409 plano con code y envuelto con details.code', () => {
    expect(
      isDuplicatePhoneError(new ApiError(409, { error: 'Ya enviado', code: 'duplicate_phone' }))
    ).toBe(true)
    expect(
      isDuplicatePhoneError(
        new ApiError(409, {
          success: false,
          error: { message: 'x', status_code: 409, details: { code: ['duplicate_phone'] } },
        })
      )
    ).toBe(true)
    expect(isDuplicatePhoneError(new ApiError(409, { error: 'x', code: 'otro' }))).toBe(false)
    expect(isDuplicatePhoneError(new Error('duplicate_phone'))).toBe(false)
  })
})

describe('notificationManageErrorKey', () => {
  const wrapped = (status: number, code?: string[]) =>
    new ApiError(status, {
      success: false,
      error: { message: 'x', status_code: status, details: code ? { code } : {} },
    })

  it('403 sin código: solo el TM gestiona', () => {
    expect(notificationManageErrorKey(wrapped(403))).toBe('notif.errors.notTourManager')
    expect(notificationManageErrorKey(new ApiError(403, { detail: 'Solo el tour manager…' }))).toBe(
      'notif.errors.notTourManager'
    )
  })

  it('403 por cupo sigue siendo cupo, no permiso', () => {
    expect(notificationManageErrorKey(wrapped(403, ['plan_limit_reached']))).toBe(
      'notif.planLimitReached'
    )
  })

  it('409 notification_sending con `code` plano como texto', () => {
    const e = new ApiError(409, { error: 'Se está enviando', code: 'notification_sending' })
    expect(notificationManageErrorKey(e)).toBe('notif.errors.notification_sending')
  })

  it('400 *_not_in_tour con `details.code` como lista', () => {
    expect(notificationManageErrorKey(wrapped(400, ['contact_not_in_tour']))).toBe(
      'notif.errors.contact_not_in_tour'
    )
    expect(notificationManageErrorKey(wrapped(400, ['activity_not_in_tour']))).toBe(
      'notif.errors.activity_not_in_tour'
    )
    expect(notificationManageErrorKey(wrapped(400, ['event_not_in_tour']))).toBe(
      'notif.errors.event_not_in_tour'
    )
  })

  it('400 no_pending_recipients (send) y cancel_before_delete (borrar)', () => {
    expect(notificationManageErrorKey(wrapped(400, ['no_pending_recipients']))).toBe(
      'notif.errors.no_pending_recipients'
    )
    expect(notificationManageErrorKey(wrapped(400, ['cancel_before_delete']))).toBe(
      'notif.errors.cancel_before_delete'
    )
  })

  it('404 (mark_as_read sin ninguna visible) y 400 sin código conocido', () => {
    expect(notificationManageErrorKey(new ApiError(404, { detail: 'No encontrado' }))).toBe(
      'notif.errors.notFound'
    )
    expect(notificationManageErrorKey(wrapped(400, ['otro_codigo']))).toBeNull()
    expect(notificationManageErrorKey(new Error('x'))).toBeNull()
  })
})

describe('rejectedContactUuids', () => {
  it('lee details.contacts de contact_not_in_tour (envuelto y plano)', () => {
    const wrappedErr = new ApiError(400, {
      success: false,
      error: {
        message: 'x',
        status_code: 400,
        details: { contact_uuids: ['x'], contacts: ['C1', 'C2'], code: ['contact_not_in_tour'] },
      },
    })
    expect(rejectedContactUuids(wrappedErr)).toEqual(['C1', 'C2'])
    const flat = new ApiError(400, {
      error: 'x',
      details: { contacts: ['C3'], code: ['contact_not_in_tour'] },
    })
    expect(rejectedContactUuids(flat)).toEqual(['C3'])
  })

  it('otro código u otro error: lista vacía', () => {
    const other = new ApiError(400, {
      success: false,
      error: { message: 'x', status_code: 400, details: { contacts: ['C1'], code: ['otro'] } },
    })
    expect(rejectedContactUuids(other)).toEqual([])
    expect(rejectedContactUuids(new Error('x'))).toEqual([])
  })
})

describe('acceso solo TM: tm_only y crew_only_account', () => {
  function wrapped(code: string) {
    return new ApiError(403, {
      success: false,
      error: {
        message: 'Error en la solicitud',
        status_code: 403,
        details: { permission: ['Solo el tour manager...'], code: [code] },
      },
    })
  }

  it('isTmOnly lee la forma envuelta (details.code como lista)', () => {
    expect(isTmOnly(wrapped('tm_only'))).toBe(true)
    expect(isTmOnly(wrapped('plan_limit_reached'))).toBe(false)
    expect(isTmOnly(new ApiError(403, { detail: 'Forbidden' }))).toBe(false)
    expect(isTmOnly(new Error('tm_only'))).toBe(false)
  })

  it('isCrewOnlyAccount y accessErrorKey dan claves i18n, nunca el código crudo', () => {
    expect(isCrewOnlyAccount(wrapped('crew_only_account'))).toBe(true)
    expect(accessErrorKey(wrapped('tm_only'))).toBe('errors.tm_only')
    expect(accessErrorKey(wrapped('crew_only_account'))).toBe('errors.crew_only_account')
    expect(accessErrorKey(new ApiError(403, { detail: 'x' }))).toBeNull()
  })
})

describe('notificationManageErrorKey › cambio de plantilla (spec 2026-12-07 T)', () => {
  const wrapped = (status: number, code: string[]) =>
    new ApiError(status, {
      success: false,
      error: { message: 'x', status_code: status, details: { template: ['x'], code } },
    })

  it.each(TEMPLATE_CHANGE_CODES.map((c) => [c]))('400 %s → notif.errors.%s', (code) => {
    expect(notificationManageErrorKey(wrapped(400, [code]))).toBe(`notif.errors.${code}`)
  })

  it('400 invalid_timezone (zona de envío no válida) → su propio texto', () => {
    expect(notificationManageErrorKey(wrapped(400, ['invalid_timezone']))).toBe(
      'notif.errors.invalid_timezone'
    )
  })

  it('400 scheduled_in_past (hora de envío pasada) → su propio texto', () => {
    expect(notificationManageErrorKey(wrapped(400, ['scheduled_in_past']))).toBe(
      'notif.errors.scheduled_in_past'
    )
  })

  it('son exactamente los 7 códigos de la spec más invalid_timezone', () => {
    expect([...TEMPLATE_CHANGE_CODES]).toEqual([
      'template_required',
      'template_invalid',
      'template_channel_mismatch',
      'template_not_approved',
      'template_not_editable',
      'notification_locked',
      'field_not_editable',
      'invalid_timezone',
    ])
  })

  it('va antes de las ramas de 403 y 404', () => {
    expect(notificationManageErrorKey(wrapped(403, ['template_not_editable']))).toBe(
      'notif.errors.template_not_editable'
    )
    expect(notificationManageErrorKey(wrapped(404, ['notification_locked']))).toBe(
      'notif.errors.notification_locked'
    )
  })
})
