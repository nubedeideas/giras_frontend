import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { codedError } from '@/test/paymentProviders'
import type { Plan } from '@/composables/useAdminPlans'
import EditPlanModal from './EditPlanModal.vue'

function plan(overrides: Partial<Plan> = {}): Plan {
  return {
    uuid: 'PL',
    code: 'starter',
    name: 'Starter',
    description: '',
    notification_limit: 500,
    max_shows: 10,
    price: '179.00',
    currency: 'EUR',
    features: {},
    is_active: true,
    is_default: false,
    display_order: 1,
    is_unlimited_notifications: false,
    is_unlimited_shows: false,
    billing_period: 'tour',
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    ...overrides,
  }
}

const CUSTOM = plan({
  uuid: 'PL4',
  code: 'custom',
  name: 'Custom',
  notification_limit: 3000,
  max_shows: 0,
  price: '2400.00',
  is_unlimited_shows: true,
  billing_period: 'year',
})


// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lastButton(w: { findAll(selector: string): any[] }) {
  const buttons = w.findAll('button')
  return buttons[buttons.length - 1]
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => vi.unstubAllGlobals())

function mountModal(p: Plan) {
  return mount(EditPlanModal, { props: { show: true, plan: p }, global: { plugins: [i18n] } })
}

describe('EditPlanModal', () => {
  it('Custom: etiquetas anuales por cliente, ayuda y periodo', () => {
    const w = mountModal(CUSTOM)
    expect(w.get('[data-test="plan-form-price-label"]').text()).toBe('Precio anual por cliente')
    expect(w.get('[data-test="plan-form-limit-label"]').text()).toBe(
      'WhatsApp al año por cliente (compartidas entre sus giras)'
    )
    expect(w.get('[data-test="plan-form-shows-label"]').text()).toBe(
      'Shows por gira (0 = ilimitados)'
    )
    expect(w.get('[data-test="plan-form-custom-help"]').text()).toContain('Cupos Custom')
    expect(w.get('[data-test="plan-form-billing-period"]').text()).toBe('Cobro anual por cliente')
  })

  it('otros planes: etiquetas de siempre y cobro por gira', () => {
    const w = mountModal(plan())
    expect(w.get('[data-test="plan-form-price-label"]').text()).toBe('Precio')
    expect(w.find('[data-test="plan-form-custom-help"]').exists()).toBe(false)
    expect(w.get('[data-test="plan-form-billing-period"]').text()).toBe(
      'Cobro por gira (compra puntual)'
    )
  })

  it('Custom con precio y cupo 0: no llama a la API y lo explica', async () => {
    const fn = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fn)
    const w = mountModal({ ...CUSTOM, notification_limit: 0 })
    await lastButton(w).trigger('click')
    expect(fn).not.toHaveBeenCalled()
    expect(w.text()).toContain('Con precio, el plan Custom necesita un cupo de WhatsApp')
  })

  it('custom_limit_required del backend traducido', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse(codedError('custom_limit_required'), 400))
    )
    const w = mountModal(CUSTOM)
    await lastButton(w).trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Con precio, el plan Custom necesita un cupo de WhatsApp')
    expect(w.text()).not.toContain('custom_limit_required')
  })
})
