import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { ApiError } from '@/utils/apiClient'
import { codedError } from '@/test/paymentProviders'
import { providerErrorMessage } from './paymentProviderErrors'

i18n.global.locale.value = 'es'
const t = i18n.global.t as unknown as (k: string, n?: Record<string, unknown>) => string

function err(code: string, extra: Record<string, string[]> = {}, status = 400) {
  return new ApiError(status, codedError(code, extra, status))
}

describe('providerErrorMessage', () => {
  it('provider_not_configured traduce la lista missing a etiquetas', () => {
    const msg = providerErrorMessage(
      err('provider_not_configured', { missing: ['webhook_secret', 'secret_key'] }),
      t,
      'stripe'
    )
    expect(msg).toBe('Faltan datos: Signing secret del webhook, Clave secreta')
  })

  it.each([
    ['provider_not_tested', 'Prueba la conexión antes de activarlo'],
    ['base_url_not_https', 'Las URLs del servidor no son https'],
    ['provider_not_available', 'Este procesador todavía no está disponible'],
    ['key_mode_mismatch', 'Las claves no corresponden al modo elegido'],
    ['test_not_supported', 'Este procesador no tiene prueba de conexión'],
    ['refund_in_progress', 'Ya hay un reembolso solicitado para este pago'],
    ['otro_codigo', 'No se ha podido completar la acción'],
  ])('%s → mensaje traducido', (code, expected) => {
    const msg = providerErrorMessage(err(code), t, 'viva_wallet')
    expect(msg).toBe(expected)
    expect(msg).not.toContain(code)
  })

  it('plans_currency_mismatch con planes y procesador', () => {
    const msg = providerErrorMessage(
      err('plans_currency_mismatch', { plans: ['starter', 'premium'] }),
      t,
      'viva_wallet'
    )
    expect(msg).toBe('Estos planes usan una moneda que Viva Wallet no admite: starter, premium')
  })

  it('invalid_value, unknown_field y required_for_active_provider con el campo', () => {
    expect(providerErrorMessage(err('invalid_value', { field: ['merchant_id'] }), t, 'viva_wallet')).toBe(
      'Valor no válido: Merchant ID'
    )
    expect(providerErrorMessage(err('unknown_field', { field: ['foo'] }), t, 'stripe')).toBe(
      'Campo no admitido: foo'
    )
    expect(
      providerErrorMessage(err('required_for_active_provider', { field: ['api_key'] }), t, 'cobry')
    ).toBe('Este dato es obligatorio mientras el procesador esté activo: API key')
    expect(providerErrorMessage(err('invalid_value', { field: ['mode'] }), t, 'stripe')).toBe(
      'Valor no válido: Modo'
    )
  })

  it('sin código: mensaje del ApiError o fallback', () => {
    expect(providerErrorMessage(new ApiError(502, { error: 'x' }, { fallback: 'Caída' }), t)).toBe(
      'Caída'
    )
    expect(providerErrorMessage('raro', t, null, 'Fallback')).toBe('Fallback')
  })
})

describe('providerTestMessage', () => {
  it('traduce los textos conocidos y devuelve null con los demás', async () => {
    const { providerTestMessage } = await import('./paymentProviders')
    expect(providerTestMessage('Conexión correcta con Stripe (modo real)', t)).toBe(
      'Conexión correcta con Stripe (modo real)'
    )
    expect(providerTestMessage('Credenciales no válidas', t)).toBe('Credenciales no válidas')
    expect(providerTestMessage('Algo que dice la pasarela', t)).toBeNull()
  })
})
