/**
 * Errores con código de la API de procesadores de pago y del reembolso (spec 2026-12-02 pagos,
 * §4.5 y §5.3). Llegan envueltos: `error.details = {code: [...], missing?: [...], plans?: [...],
 * field?: [...], message: [...]}` → `ApiError.fieldErrors`. Nunca se muestra el código crudo.
 */
import type { PaymentProviderCode } from '@/composables/useAdminPaymentProviders'
import { ApiError } from '@/utils/apiClient'
import { apiErrorCodes, hasApiErrorCode } from '@/utils/notificationErrors'
import { providerFieldLabel, providerLabel } from '@/utils/paymentProviders'
import type { Translate } from '@/utils/reminders'

function detailList(e: unknown, key: string): string[] {
  if (!(e instanceof ApiError) || !e.fieldErrors) return []
  const v = (e.fieldErrors as Record<string, unknown>)[key]
  if (typeof v === 'string') return [v]
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string')
  return []
}

/** Mensaje traducido de un error de la API de procesadores; `fallback` si no hay ninguno legible. */
export function providerErrorMessage(
  e: unknown,
  t: Translate,
  provider?: PaymentProviderCode | null,
  fallback = ''
): string {
  const fields = (key: string) =>
    detailList(e, key)
      .map((name) => providerFieldLabel(name, t, provider))
      .join(', ')
  const withFields = (key: string) => {
    const list = fields('field')
    return list ? `${t(key)}: ${list}` : t(key)
  }
  const name = provider ? providerLabel(provider, t) : ''

  if (hasApiErrorCode(e, 'provider_not_configured')) {
    return t('admin.providers.errors.providerNotConfigured', { fields: fields('missing') || '—' })
  }
  if (hasApiErrorCode(e, 'provider_not_tested')) return t('admin.providers.errors.providerNotTested')
  if (hasApiErrorCode(e, 'plans_currency_mismatch')) {
    return t('admin.providers.errors.plansCurrencyMismatch', {
      provider: name,
      plans: detailList(e, 'plans').join(', ') || '—',
    })
  }
  if (hasApiErrorCode(e, 'base_url_not_https')) return t('admin.providers.errors.baseUrlNotHttps')
  if (hasApiErrorCode(e, 'provider_not_available')) {
    return t('admin.providers.errors.providerNotAvailable')
  }
  if (hasApiErrorCode(e, 'key_mode_mismatch')) return t('admin.providers.errors.keyModeMismatch')
  if (hasApiErrorCode(e, 'required_for_active_provider')) {
    return withFields('admin.providers.errors.requiredForActiveProvider')
  }
  if (hasApiErrorCode(e, 'unknown_field')) return withFields('admin.providers.errors.unknownField')
  if (hasApiErrorCode(e, 'invalid_value')) return withFields('admin.providers.errors.invalidValue')
  if (hasApiErrorCode(e, 'test_not_supported')) return t('admin.providers.errors.testNotSupported')
  if (hasApiErrorCode(e, 'refund_in_progress')) return t('admin.refund.inProgress')
  // Código sin mapear: `ApiError.message` sería el propio código (primer valor de `details`).
  if (apiErrorCodes(e).length) return t('admin.providers.errors.generic')
  if (e instanceof Error && e.message) return e.message
  return fallback
}
