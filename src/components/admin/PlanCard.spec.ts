import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import type { Plan } from '@/composables/useAdminPlans'
import PlanCard from './PlanCard.vue'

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

const price = (w: ReturnType<typeof mount>) =>
  w.get('[data-test="plan-card-price"]').text().replace(/\s/g, ' ')

beforeEach(() => {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

describe('PlanCard', () => {
  it('plan de gira: sufijo «/gira», sin aviso Custom', () => {
    const w = mount(PlanCard, { props: { plan: plan() }, global: { plugins: [i18n] } })
    expect(price(w)).toBe('179,00 €/gira')
    expect(w.find('[data-test="plan-card-custom-hint"]').exists()).toBe(false)
  })

  it('Custom: sufijo «/año» y aviso de condiciones por cliente', () => {
    const w = mount(PlanCard, {
      props: { plan: plan({ code: 'custom', name: 'Custom', price: '2400.00', billing_period: 'year' }) },
      global: { plugins: [i18n] },
    })
    expect(price(w)).toBe('2400,00 €/año')
    expect(w.get('[data-test="plan-card-custom-hint"]').text()).toContain('Cupos Custom')
    i18n.global.locale.value = 'en'
    const en = mount(PlanCard, {
      props: { plan: plan({ code: 'custom', price: '2400.00', billing_period: 'year' }) },
      global: { plugins: [i18n] },
    })
    expect(price(en)).toContain('/year')
  })
})
