import { apiClient } from '@/utils/apiClient'
import type { Paginated } from '@/types'
import type { BillingPeriod, PlanCode, SubscriptionStatus } from './useAdminSubscriptions'
import type { PoolState, PoolSummary, PoolTour } from './useAdminCustomPools'
import type { PaymentListItem } from './useAdminPayments'

/** Reserva de cupo de WhatsApp del historial (`GET /api/tours/{uuid}/subscription/history/`). */
export interface NotificationUsageEntry {
  uuid: string
  recipients_count: number
  plan_code: PlanCode
  channel: string
  notifications_used_before: number
  notifications_used_after: number
  notification_limit: number
  created_at: string
}

export interface SubscriptionPlanRef {
  uuid: string
  code: PlanCode
  name: string
  notification_limit: number
  max_shows: number
  price: string
  currency: string
  billing_period: BillingPeriod
}

/** GET /api/tours/{tour}/subscription/ */
export interface ClientSubscription {
  uuid: string
  status: SubscriptionStatus
  plan: SubscriptionPlanRef
  notifications_used: number
  remaining_notifications: number
  usage_percentage: number
  shows_used: number
  shows_limit: number
  is_active: boolean
  /** Plan Custom: plan anual del cliente (vigente, pendiente o el último); `null` en el resto. */
  custom_pool: PoolSummary | null
}

/** GET /api/tours/{tour}/subscription/usage/ */
export interface SubscriptionUsage {
  plan_code: PlanCode
  plan_name: string
  notifications_used: number
  notification_limit: number
  remaining: number
  usage_percentage: number
  is_unlimited: boolean
  shows_used: number
  shows_limit: number
  is_active: boolean
  /** Con Custom: uso, límite y restante de arriba son los del pool del cliente. */
  custom_pool?: PoolSummary | null
}

/** Campos que `change-plan` añade cuando el plan elegido es Custom (pago anual por cliente). */
interface ChangePlanCustomExtra {
  message?: string
  billing_period?: BillingPeriod
  custom_pool?: PoolSummary | null
}

export type ChangePlanResult =
  | ({ status: 'no_change' } & ChangePlanCustomExtra)
  | ({ status: 'admin_setup_required' } & ChangePlanCustomExtra)
  | ({
      status: 'payment_required'
      payment_url: string
      subscription: ClientSubscription
    } & ChangePlanCustomExtra)
  | ({ status: 'success' } & ChangePlanCustomExtra)

/** GET /api/subscriptions/custom-plan/ — `MyCustomPlanSerializer` (solo el titular). */
export interface MyCustomPlan extends PoolSummary {
  state: PoolState
  valid_from: string | null
  price: string
  currency: string
  is_owner: true
  renewal_available: boolean
  /** Enlace del pago pendiente del cliente (renovación o alta), si lo hay. */
  pending_payment_url: string | null
  /**
   * Renovación ya abierta del cliente: `pending_payment` (creada, sin pagar) o `scheduled`
   * (pagada; empieza al acabar el periodo vigente); `null` si no hay.
   */
  open_renewal: 'pending_payment' | 'scheduled' | null
  tours: PoolTour[]
}

/** POST /api/subscriptions/custom-plan/renew/ */
export interface RenewCustomPlanResult {
  status: 'payment_required'
  billing_period: 'year'
  payment_url: string
  pool: MyCustomPlan | null
}

export function useSubscription() {
  function base(tourUuid: string) {
    return `/tours/${tourUuid}/subscription`
  }

  function get(tourUuid: string): Promise<ClientSubscription> {
    return apiClient.get<ClientSubscription>(`${base(tourUuid)}/`, {
      fallback: 'Error al cargar la suscripción',
    })
  }

  function usage(tourUuid: string): Promise<SubscriptionUsage> {
    return apiClient.get<SubscriptionUsage>(`${base(tourUuid)}/usage/`, {
      fallback: 'Error al cargar el consumo',
    })
  }

  function history(
    tourUuid: string
  ): Promise<Paginated<NotificationUsageEntry> | NotificationUsageEntry[]> {
    return apiClient.get(`${base(tourUuid)}/history/`, { fallback: 'Error al cargar el historial' })
  }

  function payments(tourUuid: string): Promise<Paginated<PaymentListItem> | PaymentListItem[]> {
    return apiClient.get(`${base(tourUuid)}/payments/`, { fallback: 'Error al cargar los pagos' })
  }

  function changePlan(tourUuid: string, planCode: PlanCode): Promise<ChangePlanResult> {
    return apiClient.post<ChangePlanResult>(
      `${base(tourUuid)}/change-plan/`,
      { plan_code: planCode },
      { fallback: 'Error al cambiar el plan' }
    )
  }

  function cancel(tourUuid: string, reason?: string): Promise<ClientSubscription> {
    return apiClient.post<ClientSubscription>(
      `${base(tourUuid)}/cancel/`,
      reason ? { reason } : {},
      { fallback: 'Error al cancelar' }
    )
  }

  /** Plan Custom del usuario como titular (`pool: null` si no tiene ninguno). */
  function myCustomPlan(): Promise<{ pool: MyCustomPlan | null }> {
    return apiClient.get<{ pool: MyCustomPlan | null }>('/subscriptions/custom-plan/', {
      fallback: 'Error al cargar el plan Custom',
    })
  }

  /** Renueva (o paga el pendiente de) el plan Custom del titular: devuelve el enlace de pago. */
  function renewCustomPlan(): Promise<RenewCustomPlanResult> {
    return apiClient.post<RenewCustomPlanResult>('/subscriptions/custom-plan/renew/', undefined, {
      fallback: 'Error al renovar el plan Custom',
    })
  }

  return { get, usage, history, payments, changePlan, cancel, myCustomPlan, renewCustomPlan }
}
