import { getCurrentScope, onScopeDispose, ref } from 'vue'
import { ApiError } from '@/utils/apiClient'
import {
  useBilling,
  type PaymentReturnParams,
  type PaymentReturnStatus,
} from '@/composables/useBilling'

/**
 * Estado de la página de retorno del checkout (spec 2026-12-02 pagos, §4.4).
 *
 * - `checking`: primera consulta en curso.
 * - `completed`: pagado y plan activo (`plan_activated`).
 * - `received`: pagado pero el plan pagado no se ha activado (pago tardío o gira cancelada, D9).
 * - `refunded` / `failed`: estado final del pago.
 * - `pending`: el pago sigue pendiente; `polling` indica si se sigue consultando.
 * - `cancelled`: el TM canceló en la pasarela y el pago no se ha completado.
 * - `not_found` (404), `invalid` (400 `invalid_params` o URL sin `payment`/`s`), `error` (otros).
 */
export type PaymentReturnPhase =
  | 'checking'
  | 'completed'
  | 'received'
  | 'refunded'
  | 'failed'
  | 'pending'
  | 'cancelled'
  | 'not_found'
  | 'invalid'
  | 'error'

export interface PaymentReturnOptions {
  /** `null` si la URL no trae `payment` ni `s`: no se llama a la API. */
  params: () => PaymentReturnParams | null
  /** `success`: sondea mientras siga pendiente. `cancel`: una sola consulta sin pistas. */
  outcome: () => 'success' | 'cancel'
  /**
   * Intervalo del sondeo. El backend consulta la pasarela como mucho una vez cada 10 s por pago
   * (caché `payreturn:`): con 12 s cada consulta cae fuera de la ventana anterior.
   */
  intervalMs?: number
  /** Consultas máximas (incluida la primera) antes de dar el pago por «confirmándose». */
  maxAttempts?: number
}

export const PAYMENT_RETURN_INTERVAL_MS = 12_000
export const PAYMENT_RETURN_MAX_ATTEMPTS = 12

export function usePaymentReturn(opts: PaymentReturnOptions) {
  const api = useBilling()
  const interval = opts.intervalMs ?? PAYMENT_RETURN_INTERVAL_MS
  const maxAttempts = opts.maxAttempts ?? PAYMENT_RETURN_MAX_ATTEMPTS

  const result = ref<PaymentReturnStatus | null>(null)
  const phase = ref<PaymentReturnPhase>('checking')
  const polling = ref(false)

  // Guardia de respuesta obsoleta: `start()` de nuevo, `stop()` o desmontar invalidan las
  // peticiones en vuelo y el temporizador pendiente.
  let request = 0
  let attempts = 0
  let timer: ReturnType<typeof setTimeout> | null = null

  function clearTimer() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function stop() {
    request++
    clearTimer()
    polling.value = false
  }

  function phaseFor(data: PaymentReturnStatus, outcome: 'success' | 'cancel'): PaymentReturnPhase {
    const status = data.status
    if (status === 'completed') return data.plan_activated ? 'completed' : 'received'
    if (status === 'refunded') return 'refunded'
    if (outcome === 'cancel') return 'cancelled'
    return status === 'failed' ? 'failed' : 'pending'
  }

  async function check(id: number) {
    const params = opts.params()
    if (!params) {
      phase.value = 'invalid'
      polling.value = false
      return
    }
    const outcome = opts.outcome()
    // En cancelación no se mandan pistas de reconciliación (`session_id`, `t`).
    const query: PaymentReturnParams =
      outcome === 'cancel' ? { provider: params.provider, payment: params.payment, s: params.s } : params
    attempts++
    try {
      const data = await api.paymentReturn(query)
      if (id !== request) return
      result.value = data
      phase.value = phaseFor(data, outcome)
    } catch (e) {
      if (id !== request) return
      // Un fallo puntual durante el sondeo no tapa el estado pendiente ya conocido.
      if (!(result.value && phase.value === 'pending')) {
        if (e instanceof ApiError && e.status === 404) phase.value = 'not_found'
        else if (e instanceof ApiError && e.status === 400) phase.value = 'invalid'
        else phase.value = 'error'
        polling.value = false
        return
      }
    }
    if (phase.value === 'pending' && outcome === 'success' && attempts < maxAttempts) {
      polling.value = true
      timer = setTimeout(() => {
        timer = null
        void check(id)
      }, interval)
    } else {
      polling.value = false
    }
  }

  /** Arranca (o reinicia) la comprobación. */
  function start(): Promise<void> {
    stop()
    attempts = 0
    result.value = null
    phase.value = 'checking'
    return check(request)
  }

  if (getCurrentScope()) onScopeDispose(stop)

  return { result, phase, polling, start, stop }
}
