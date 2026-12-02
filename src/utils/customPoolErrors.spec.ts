import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { ApiError } from '@/utils/apiClient'
import { codedError } from '@/test/paymentProviders'
import { CUSTOM_POOL_ERROR_KEYS, customPoolErrorMessage, firstFieldMessage } from './customPoolErrors'

i18n.global.locale.value = 'es'
const t = i18n.global.t as unknown as (k: string, n?: Record<string, unknown>) => string

function err(code: string, status = 400) {
  return new ApiError(status, codedError(code, {}, status))
}

describe('customPoolErrorMessage', () => {
  it.each([
    ['pending_pool_exists', 'Este cliente ya tiene un cupo pendiente de pago'],
    ['pool_already_paid', 'Este cupo ya está pagado'],
    ['pool_cancelled', 'Este cupo está cancelado'],
    ['pool_has_payments', 'Tiene pagos: desactívalo en lugar de borrarlo'],
    ['renewal_exists', 'Ya hay una renovación en curso'],
    ['note_required', 'Escribe una nota'],
    ['pool_payment_in_progress', 'Hay un pago en curso: espera a que se complete o caduque'],
    ['currency_not_supported', 'El procesador activo no admite esta moneda'],
    ['custom_limit_required', 'Con precio, el plan Custom necesita un cupo de WhatsApp'],
    ['no_custom_plan', 'No tienes un plan Custom'],
    ['renewal_not_available', 'La renovación se abre 30 días antes del vencimiento'],
    ['otro_codigo', 'No se ha podido completar la acción'],
  ])('%s → mensaje traducido, nunca el código', (code, expected) => {
    const msg = customPoolErrorMessage(err(code, code.startsWith('pool_already') ? 409 : 400), t)
    expect(msg).toBe(expected)
    expect(msg).not.toContain(code)
  })

  it('todos los códigos tienen texto en es y en', () => {
    for (const key of Object.values(CUSTOM_POOL_ERROR_KEYS)) {
      i18n.global.locale.value = 'es'
      expect(t(key)).not.toBe(key)
      i18n.global.locale.value = 'en'
      expect(t(key)).not.toBe(key)
    }
    i18n.global.locale.value = 'es'
  })

  it('410 allocation_removed en plano (sin envoltorio)', () => {
    const e = new ApiError(410, { error: 'El reparto…', code: 'allocation_removed' })
    expect(customPoolErrorMessage(e, t)).toBe(
      'El reparto por gira ya no existe: el cupo Custom es compartido por cliente'
    )
  })

  it('502 de la pasarela → mensaje genérico del pago; sin código → message o fallback', () => {
    const e502 = new ApiError(502, { error: 'Cobry: timeout interno' })
    expect(customPoolErrorMessage(e502, t)).toBe(
      'No se ha podido generar el enlace de pago. Inténtalo de nuevo en unos minutos.'
    )
    expect(customPoolErrorMessage(new Error('Sin red'), t)).toBe('Sin red')
    expect(customPoolErrorMessage(null, t, 'Error')).toBe('Error')
  })

  it('panel admin: el mensaje de campo del backend antes que el genérico', () => {
    const e = new ApiError(
      400,
      codedError('invalid_value', { valid_until: ['Se solapa con otro periodo del cliente'] })
    )
    expect(firstFieldMessage(e)).toBe('Se solapa con otro periodo del cliente')
    expect(customPoolErrorMessage(e, t, '', { fieldMessage: true })).toBe(
      'Se solapa con otro periodo del cliente'
    )
    // Sin la opción (vista del TM), el texto traducido por código.
    expect(customPoolErrorMessage(e, t)).toContain('Revisa los datos')
    // Sin mensaje de campo: el del código.
    expect(customPoolErrorMessage(err('pool_already_paid', 409), t, '', { fieldMessage: true })).toBe(
      'Este cupo ya está pagado'
    )
  })
})
