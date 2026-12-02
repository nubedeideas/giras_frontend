/**
 * Errores con código del plan Custom anual (anexo de pagos 2026-12-02, §5): los manda el backend
 * en `error.details.code` (400/409). Nunca se muestra el código crudo.
 */
import { ApiError } from '@/utils/apiClient'
import { apiErrorCodes, hasApiErrorCode } from '@/utils/notificationErrors'
import type { Translate } from '@/utils/reminders'

/** Código del backend → clave i18n. */
export const CUSTOM_POOL_ERROR_KEYS: Record<string, string> = {
  pending_pool_exists: 'admin.pools.errors.pendingPoolExists',
  pool_already_paid: 'admin.pools.errors.poolAlreadyPaid',
  pool_cancelled: 'admin.pools.errors.poolCancelled',
  pool_has_payments: 'admin.pools.errors.poolHasPayments',
  renewal_exists: 'admin.pools.errors.renewalExists',
  note_required: 'admin.pools.errors.noteRequired',
  pool_payment_in_progress: 'admin.pools.errors.poolPaymentInProgress',
  currency_not_supported: 'admin.pools.errors.currencyNotSupported',
  invalid_value: 'admin.pools.errors.invalidValue',
  custom_limit_required: 'admin.plans.errors.customLimitRequired',
  allocation_removed: 'admin.pools.errors.allocationRemoved',
  no_custom_plan: 'customPlan.errors.noCustomPlan',
  renewal_not_available: 'customPlan.errors.renewalNotAvailable',
}

/** `code` de una respuesta plana (`{error, code}`, p. ej. el 410 de `allocate/`). */
function plainCode(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null
  const data = e.data as { code?: unknown } | null
  return data && typeof data === 'object' && typeof data.code === 'string' ? data.code : null
}

/** Claves de `details` que no son mensajes de campo. */
const NON_FIELD_KEYS = new Set(['code', 'message', 'non_field_errors'])

/**
 * Primer mensaje de campo de `error.details` (`valid_until`, `pool`, `price`…): el backend los
 * manda ya en español y dicen qué falla exactamente (p. ej. «Se solapa con otro periodo del
 * cliente»). `null` si no hay ninguno.
 */
export function firstFieldMessage(e: unknown): string | null {
  if (!(e instanceof ApiError) || !e.fieldErrors) return null
  for (const [key, value] of Object.entries(e.fieldErrors as Record<string, unknown>)) {
    if (NON_FIELD_KEYS.has(key)) continue
    const list = Array.isArray(value) ? value : [value]
    const text = list.find((v): v is string => typeof v === 'string' && v.trim() !== '')
    if (text) return text
  }
  return null
}

export interface CustomPoolErrorOptions {
  /**
   * Panel Super Admin: antes que el texto por código, el mensaje de campo del backend (más
   * concreto). El genérico queda como último recurso.
   */
  fieldMessage?: boolean
}

/**
 * Mensaje traducido de un error del plan Custom. 502 (la pasarela no generó el enlace) → texto
 * genérico del pago; código sin mapear → genérico; sin código → `ApiError.message` o `fallback`.
 */
export function customPoolErrorMessage(
  e: unknown,
  t: Translate,
  fallback = '',
  opts: CustomPoolErrorOptions = {}
): string {
  if (opts.fieldMessage) {
    const field = firstFieldMessage(e)
    if (field) return field
  }
  for (const [code, key] of Object.entries(CUSTOM_POOL_ERROR_KEYS)) {
    if (hasApiErrorCode(e, code) || plainCode(e) === code) return t(key)
  }
  if (e instanceof ApiError && e.status === 502) return t('plan.paymentLinkError')
  if (apiErrorCodes(e).length) return t('admin.pools.errors.generic')
  if (e instanceof Error && e.message) return e.message
  return fallback
}
