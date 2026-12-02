import { apiClient, buildQuery } from '@/utils/apiClient'
import type { Paginated } from '@/types'

/**
 * Plan Custom anual por cliente (anexo de pagos 2026-12-02, F6). Estado derivado del pool en el
 * backend (`CustomPlanPool.state`), en este orden: cancelado, pendiente de pago, programado
 * (renovación pagada por adelantado), vencido, activo.
 */
export type PoolState = 'pending_payment' | 'scheduled' | 'active' | 'expired' | 'cancelled'

export const POOL_STATES: PoolState[] = [
  'active',
  'scheduled',
  'pending_payment',
  'expired',
  'cancelled',
]

/** `PoolSummarySerializer`: en change-plan, usage y `SubscriptionSerializer.custom_pool`. */
export interface PoolSummary {
  uuid: string
  state: PoolState
  /** ISO UTC; `null` = sin vencimiento (pools anteriores al plan anual). */
  valid_until: string | null
  total_notifications: number
  notifications_used: number
  remaining_notifications: number
}

export interface PoolTour {
  uuid: string
  name: string
}

export interface PoolLastPayment {
  uuid: string
  status: 'pending' | 'completed' | 'failed' | 'refunded'
  /** Solo con el pago `pending`. */
  payment_url: string | null
}

/** GET /api/admin/custom-pools/ — `AdminCustomPoolSerializer`. */
export interface CustomPool extends PoolSummary {
  /** uuid del cliente (lectura y escritura). */
  user: string
  user_email: string
  /** Decimal en texto, como `Plan.price`. */
  price: string
  currency: string
  is_active: boolean
  notes: string
  activated_at: string | null
  valid_from: string | null
  activation_note: string
  /** uuid del periodo anterior. */
  renewed_from: string | null
  renewal_available: boolean
  last_payment: PoolLastPayment | null
  tours: PoolTour[]
  created_at: string
  updated_at: string
}

/** POST /api/admin/custom-pools/ (sin `price`/`total_notifications` → los del catálogo Custom). */
export interface CreateCustomPoolPayload {
  user: string
  total_notifications?: number
  price?: string
  currency?: string
  notes?: string
}

/** PATCH /api/admin/custom-pools/{uuid}/ (`valid_until` solo en un pool activado). */
export interface UpdateCustomPoolPayload {
  total_notifications?: number
  price?: string
  currency?: string
  notes?: string
  valid_until?: string
  is_active?: boolean
}

/** POST /api/admin/custom-pools/{uuid}/renew/ (sin condiciones → las del último periodo). */
export interface RenewCustomPoolPayload {
  total_notifications?: number
  price?: string
  currency?: string
  send_payment_link?: boolean
}

/** POST /api/admin/custom-pools/{uuid}/request-payment/ */
export interface RequestPoolPaymentResponse {
  payment_url: string
  payment_uuid: string
  /** El enlace es el de un pago pendiente de menos de 24 h. */
  reused: boolean
  pool: CustomPool
}

/** 201 de renew: el pool nuevo (pendiente de pago) y el enlace si se pidió. */
export type RenewCustomPoolResponse = CustomPool & { payment_url?: string }

export interface CustomPoolFilters {
  search?: string
  state?: PoolState
}

export function useAdminCustomPools() {
  function list(query: string | CustomPoolFilters = {}): Promise<Paginated<CustomPool>> {
    const url =
      typeof query === 'string'
        ? query
        : `/admin/custom-pools/?${buildQuery({ page_size: 20, ...query })}`
    return apiClient.get<Paginated<CustomPool>>(url, {
      fallback: 'Error al cargar los cupos Custom',
    })
  }

  function create(payload: CreateCustomPoolPayload): Promise<CustomPool> {
    return apiClient.post<CustomPool>('/admin/custom-pools/', payload, {
      fallback: 'Error al crear el cupo',
    })
  }

  function update(uuid: string, payload: UpdateCustomPoolPayload): Promise<CustomPool> {
    return apiClient.patch<CustomPool>(`/admin/custom-pools/${uuid}/`, payload, {
      fallback: 'Error al actualizar el cupo',
    })
  }

  function remove(uuid: string): Promise<void> {
    return apiClient.delete(`/admin/custom-pools/${uuid}/`, {
      fallback: 'Error al eliminar el cupo',
    })
  }

  /** Enlace de pago del pool con el procesador activo; `sendEmail` lo manda al cliente. */
  function requestPayment(uuid: string, sendEmail = true): Promise<RequestPoolPaymentResponse> {
    return apiClient.post<RequestPoolPaymentResponse>(
      `/admin/custom-pools/${uuid}/request-payment/`,
      { send_email: sendEmail },
      { fallback: 'Error al generar el enlace de pago' }
    )
  }

  /** Activa el periodo sin pago en la plataforma (transferencia): `note` obligatoria, sin factura. */
  function activate(uuid: string, note: string): Promise<CustomPool> {
    return apiClient.post<CustomPool>(
      `/admin/custom-pools/${uuid}/activate/`,
      { note },
      { fallback: 'Error al activar el cupo' }
    )
  }

  function renew(uuid: string, body: RenewCustomPoolPayload = {}): Promise<RenewCustomPoolResponse> {
    return apiClient.post<RenewCustomPoolResponse>(`/admin/custom-pools/${uuid}/renew/`, body, {
      fallback: 'Error al renovar el cupo',
    })
  }

  return { list, create, update, remove, requestPayment, activate, renew }
}
