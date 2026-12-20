import { ref } from 'vue'
import { ApiError, apiClient } from '@/utils/apiClient'
import { apiErrorCodes } from '@/utils/notificationErrors'

// ─── Types ────────────────────────────────────────────────────────────────────

/** Estado del canal: `none` = el usuario nunca lo ha pedido (no hay fila en el backend). */
export type TmChannelStatus = 'none' | 'pending' | 'active' | 'revoked'

export type TmChannelRevokedReason = 'user' | 'phone_changed' | 'delivery_failed' | 'admin'

/**
 * `TmChannel` de GET /api/tm-actions/channel/ y de los POST `activate/` (202, `pending`) y
 * `deactivate/` (200, `revoked`). Spec 2026-12-19-conector-acciones-tm-whatsapp §5.8.
 * El número en claro nunca sale de la API: solo `phone_masked` («+34 6•• ••• •12»).
 */
export interface TmChannel {
  status: TmChannelStatus
  phone_masked: string | null
  consent_at: string | null
  verified_at: string | null
  activation_expires_at: string | null
  revoked_reason: TmChannelRevokedReason | null
}

/** Body de POST /api/tm-actions/channel/activate/. */
export interface TmChannelActivatePayload {
  /** E.164; el backend lo normaliza (`normalize_whatsapp_phone`). */
  phone: string
  consent: true
}

// ─── Errores (§5.8) ───────────────────────────────────────────────────────────

export const TM_ONLY = 'tm_only'
export const PHONE_IN_USE = 'phone_in_use'
export const ACTIVATION_LIMIT = 'activation_limit'
export const WHATSAPP_UNAVAILABLE = 'whatsapp_unavailable'
export const CONSENT_REQUIRED = 'consent_required'
export const CHANNEL_NOT_ACTIVE = 'channel_not_active'

function strings(v: unknown): string[] {
  if (typeof v === 'string') return [v]
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string')
  return []
}

/**
 * Códigos de un error del canal. Además de `details.code` (lista, lo lee `apiErrorCodes`), acepta
 * `code` suelto en el cuerpo plano o dentro de `error` (la spec escribe `code: phone_in_use` sin
 * fijar la forma) y `consent_required` dentro de `details.consent`.
 */
export function tmChannelErrorCodes(e: unknown): string[] {
  if (!(e instanceof ApiError)) return []
  const codes = [...apiErrorCodes(e), ...strings(e.fieldErrors?.consent)]
  const data = e.data
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const d = data as Record<string, unknown>
    codes.push(...strings(d.code))
    const err = d.error
    if (err && typeof err === 'object' && !Array.isArray(err)) {
      codes.push(...strings((err as Record<string, unknown>).code))
    }
  }
  return codes
}

// ─── Composable ───────────────────────────────────────────────────────────────

/** Canal de WhatsApp del TM (fase C1): consultar, activar y desactivar. */
export function useTmChannel() {
  const loading = ref(false)
  const error = ref<string | null>(null)

  /** GET /api/tm-actions/channel/ (200 `TmChannel`). */
  async function getChannel(): Promise<TmChannel> {
    loading.value = true
    error.value = null
    try {
      return await apiClient.get<TmChannel>('/tm-actions/channel/')
    } catch (e) {
      error.value = e instanceof Error ? e.message : null
      throw e
    } finally {
      loading.value = false
    }
  }

  /**
   * POST /api/tm-actions/channel/activate/ → 202 `TmChannel` (`pending`). Errores: 400
   * `details.phone` / `details.consent=["consent_required"]`, 403 `tm_only`, 409 `phone_in_use`,
   * 429 `activation_limit` (o throttle sin código), 503 `whatsapp_unavailable`.
   */
  async function activate(payload: TmChannelActivatePayload): Promise<TmChannel> {
    return apiClient.post<TmChannel>('/tm-actions/channel/activate/', payload)
  }

  /** POST /api/tm-actions/channel/deactivate/ → 200 `TmChannel` (`revoked`); 409 `channel_not_active`. */
  async function deactivate(): Promise<TmChannel> {
    return apiClient.post<TmChannel>('/tm-actions/channel/deactivate/')
  }

  return { loading, error, getChannel, activate, deactivate }
}
