import type { CustomPool, PoolSummary } from '@/composables/useAdminCustomPools'
import type { MyCustomPlan } from '@/composables/useSubscription'

/** `PoolSummary` de un plan Custom activo hasta el 2 de diciembre de 2027 (mediodía UTC). */
export function poolSummary(overrides: Partial<PoolSummary> = {}): PoolSummary {
  return {
    uuid: 'POOL1',
    state: 'active',
    valid_until: '2027-12-02T12:00:00Z',
    total_notifications: 1000,
    notifications_used: 250,
    remaining_notifications: 750,
    ...overrides,
  }
}

/** `AdminCustomPool` del panel Super Admin. */
export function customPool(overrides: Partial<CustomPool> = {}): CustomPool {
  return {
    ...poolSummary(),
    user: 'U1',
    user_email: 'agencia@x.es',
    price: '1200.00',
    currency: 'EUR',
    is_active: true,
    notes: '',
    activated_at: '2026-12-02T12:00:00Z',
    valid_from: '2026-12-02T12:00:00Z',
    activation_note: '',
    renewed_from: null,
    renewal_available: false,
    last_payment: null,
    tours: [{ uuid: 'T1', name: 'Gira Norte' }],
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-02T12:00:00Z',
    ...overrides,
  }
}

/** `MyCustomPlan` del titular. */
export function myCustomPlan(overrides: Partial<MyCustomPlan> = {}): MyCustomPlan {
  return {
    ...poolSummary(),
    valid_from: '2026-12-02T12:00:00Z',
    price: '1200.00',
    currency: 'EUR',
    is_owner: true,
    renewal_available: false,
    pending_payment_url: null,
    open_renewal: null,
    tours: [
      { uuid: 'T1', name: 'Gira Norte' },
      { uuid: 'T2', name: 'Gira Sur' },
    ],
    ...overrides,
  }
}
