import { apiClient, buildQuery } from '@/utils/apiClient'
import type { Paginated } from '@/types'
import type { PaymentProviderCode } from './useAdminPaymentProviders'

/** Not enumerated exactly by the backend spec — treated as an open string, only 'completed' is load-bearing (refund eligibility). */
export type PaymentStatus = string

/** `tour_plan`: plan de una gira; `custom_pool`: plan Custom anual del cliente (sin gira). */
export type PaymentKind = 'tour_plan' | 'custom_pool'

/** `PaymentListSerializer` (TM: my-billing, subscription/payments). */
export interface PaymentListItem {
  uuid: string
  kind: PaymentKind
  /** Solo en pagos del plan Custom anual. */
  custom_pool_uuid: string | null
  user_email: string
  /** `null` en pagos del plan Custom anual. */
  tour_name: string | null
  tour_uuid: string | null
  amount: string
  currency: string
  status: PaymentStatus
  authorization_code: string | null
  payment_date: string | null
  created_at: string
}

/** GET /api/admin/payments/ — `AdminPaymentListSerializer`: añade procesador, prueba y reembolso pedido. */
export interface AdminPaymentListItem extends PaymentListItem {
  provider: PaymentProviderCode
  is_test: boolean
  refund_requested_at: string | null
}

/** GET /api/admin/payments/{uuid}/ — `AdminPaymentSerializer`. */
export interface PaymentDetail extends AdminPaymentListItem {
  notes: string
  subscription_plan: string | null
  user_full_name: string
  provider_reference: string | null
  external_payment_id: string | null
}

export interface PaymentFilters {
  status?: string
  currency?: string
  search?: string
  provider?: PaymentProviderCode
  is_test?: boolean
  kind?: PaymentKind
  /** Uuid del pagador (`Payment.user`), spec 2026-12-06 §3.5. */
  user?: string
  page_size?: number
}

/** POST /api/admin/payments/{uuid}/refund/ */
export interface RefundResponse {
  message: string
  refund_id: string | null
  status: string
  payment_status: PaymentStatus
  provider: PaymentProviderCode
}

export function useAdminPayments() {
  function list(query: string | PaymentFilters = {}): Promise<Paginated<AdminPaymentListItem>> {
    const url =
      typeof query === 'string'
        ? query
        : `/admin/payments/?${buildQuery({ page_size: 20, ...query })}`
    return apiClient.get<Paginated<AdminPaymentListItem>>(url, {
      fallback: 'Error al cargar pagos',
    })
  }

  function get(uuid: string): Promise<PaymentDetail> {
    return apiClient.get<PaymentDetail>(`/admin/payments/${uuid}/`, {
      fallback: 'Error al cargar el pago',
    })
  }

  function refund(uuid: string, reason: string): Promise<RefundResponse> {
    return apiClient.post<RefundResponse>(
      `/admin/payments/${uuid}/refund/`,
      { reason },
      {
        fallback: 'Error al solicitar el reembolso',
        // 502: la pasarela rechazó o no respondió; el mensaje del backend no es accionable.
        statusMessages: {
          502: 'La pasarela de pago no ha respondido. Inténtalo de nuevo en unos minutos.',
        },
      }
    )
  }

  return { list, get, refund }
}
