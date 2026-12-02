import { apiClient } from '@/utils/apiClient'

/**
 * Procesadores de pago del panel Super Admin (spec 2026-12-02 pagos, §4.1 y §5.3).
 *
 * Los tipos calcan `PaymentProviderConfigPublicSerializer`, `PaymentProviderListSerializer` y la
 * respuesta de `test/` (`apps/subscriptions/serializers.py`, `views_payments.py`). Los secretos
 * nunca llegan: solo `is_set`, `last4` y `source`.
 */

export type PaymentProviderCode = 'cobry' | 'stripe' | 'viva_wallet'
export type ProviderMode = 'test' | 'live'
export type ProviderFieldSource = 'db' | 'env' | 'none'

export const PROVIDER_CODES: PaymentProviderCode[] = ['cobry', 'stripe', 'viva_wallet']

/** Estado de un secreto (`ProviderSecretStateSerializer`): nunca su valor. */
export interface ProviderSecretState {
  is_set: boolean
  /** `null` si el secreto mide menos de 12 caracteres. */
  last4: string | null
  source: ProviderFieldSource
}

/** GET /api/admin/payment-providers/{code}/ */
export interface ProviderView {
  provider: PaymentProviderCode
  label: string
  is_active: boolean
  mode: ProviderMode
  /** Solo parámetros no secretos. */
  settings: Record<string, string>
  settings_source: Record<string, ProviderFieldSource>
  secrets: Record<string, ProviderSecretState>
  configured: boolean
  /** Nombres de campo que faltan para considerarlo configurado. */
  missing: string[]
  secrets_unreadable: boolean
  /** `null` = sin comprobación de moneda (Cobry). */
  supported_currencies: string[] | null
  supports_connection_test: boolean
  last_tested_at: string | null
  last_test_ok: boolean | null
  last_test_message: string
  /** URL absoluta que hay que registrar en la pasarela. */
  webhook_url: string
  /** Eventos a activar en la pasarela; `[]` en Cobry. */
  webhook_events: string[]
  /** Solo Viva Wallet: URLs de la Payment Source. */
  return_urls: { success: string; failure: string } | null
  updated_at: string | null
}

/** GET /api/admin/payment-providers/ y respuesta de activate/ */
export interface ProviderList {
  active_provider: PaymentProviderCode
  active_source: 'db' | 'default'
  /** Siempre los tres, en orden cobry, stripe, viva_wallet. */
  providers: ProviderView[]
}

/** PATCH: ausente = sin cambio, `null` = borrar; nunca cadenas vacías (400 `invalid_value`). */
export interface ProviderUpdate {
  mode?: ProviderMode
  settings?: Record<string, string | null>
  secrets?: Record<string, string | null>
}

/** POST /api/admin/payment-providers/{code}/test/ (`ok=false` también es 200). */
export interface ProviderTestResult {
  ok: boolean
  message: string
  checked_at: string
  provider: ProviderView
}

export function useAdminPaymentProviders() {
  const base = '/admin/payment-providers'

  function list(): Promise<ProviderList> {
    return apiClient.get<ProviderList>(`${base}/`, {
      fallback: 'No se han podido cargar los procesadores de pago',
    })
  }

  function get(code: PaymentProviderCode): Promise<ProviderView> {
    return apiClient.get<ProviderView>(`${base}/${code}/`, {
      fallback: 'No se ha podido cargar el procesador de pago',
    })
  }

  function update(code: PaymentProviderCode, body: ProviderUpdate): Promise<ProviderView> {
    return apiClient.patch<ProviderView>(`${base}/${code}/`, body, {
      fallback: 'No se han podido guardar los cambios',
    })
  }

  function test(code: PaymentProviderCode): Promise<ProviderTestResult> {
    return apiClient.post<ProviderTestResult>(`${base}/${code}/test/`, undefined, {
      fallback: 'No se ha podido probar la conexión',
    })
  }

  function activate(code: PaymentProviderCode): Promise<ProviderList> {
    return apiClient.post<ProviderList>(`${base}/${code}/activate/`, undefined, {
      fallback: 'No se ha podido activar el procesador',
    })
  }

  return { list, get, update, test, activate }
}
