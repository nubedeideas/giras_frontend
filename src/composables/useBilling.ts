import { apiClient, buildQuery } from '@/utils/apiClient'
import type { Paginated } from '@/types'
import type { BillingPeriod, PlanCode } from './useAdminSubscriptions'
import type { PaymentKind, PaymentListItem } from './useAdminPayments'
import type { PoolState } from './useAdminCustomPools'

/** GET /api/subscriptions/plans/ — public catalog */
export interface PublicPlan {
  uuid: string
  code: PlanCode
  name: string
  description: string
  notification_limit: number
  max_shows: number
  price: string
  currency: string
  is_unlimited_notifications: boolean
  is_unlimited_shows: boolean
  /** `year`: Custom, pago anual por cliente; `tour`: compra por gira. */
  billing_period: BillingPeriod
}

/** Slug del procesador en la URL de retorno (`viva-wallet` con guion, no el código interno). */
export type PaymentReturnProvider = 'cobry' | 'stripe' | 'viva-wallet'

/** Query de GET /api/subscriptions/payments/return/: `payment` o, solo en Viva, `s`. */
export interface PaymentReturnParams {
  provider: PaymentReturnProvider
  payment?: string
  s?: string
  session_id?: string
  t?: string
}

/** GET /api/subscriptions/payments/return/ — `PaymentReturnStatusSerializer` (sin importes). */
export interface PaymentReturnStatus {
  payment_uuid: string
  kind: PaymentKind
  /** `null` en pagos del plan Custom anual (sin gira). */
  tour_uuid: string | null
  tour_name: string | null
  /** Fin del periodo Custom pagado; `null` en planes de gira o si aún no se ha activado. */
  valid_until: string | null
  /** Plan pagado (no necesariamente el actual de la gira). */
  plan_name: string
  status: 'pending' | 'completed' | 'failed' | 'refunded'
  /** Estado de la suscripción de la gira o, en pagos `custom_pool`, el estado del pool. */
  subscription_status: 'pending' | 'active' | 'cancelled' | PoolState | ''
  /**
   * `true` solo si la suscripción está activa en el plan pagado (un pago tardío no la activa, D9)
   * o, en `custom_pool`, si este pago activó el periodo.
   */
  plan_activated: boolean
  is_test: boolean
}

export function useBilling() {
  /** Estado del pago al volver del checkout; el backend reconcilia con la pasarela (1 vez/10 s). */
  function paymentReturn(params: PaymentReturnParams): Promise<PaymentReturnStatus> {
    return apiClient.get<PaymentReturnStatus>(
      `/subscriptions/payments/return/?${buildQuery({ ...params })}`,
      { fallback: 'No se ha podido comprobar el pago' }
    )
  }

  /** GET /api/subscriptions/my-billing/ — all of the current user's payments, across every tour */
  function myBilling(): Promise<Paginated<PaymentListItem> | PaymentListItem[]> {
    return apiClient.get('/subscriptions/my-billing/', {
      fallback: 'Error al cargar la facturación',
    })
  }

  function listPlans(): Promise<Paginated<PublicPlan> | PublicPlan[]> {
    return apiClient.get('/subscriptions/plans/', {
      auth: false,
      fallback: 'Error al cargar los planes',
    })
  }

  return { myBilling, listPlans, paymentReturn }
}
