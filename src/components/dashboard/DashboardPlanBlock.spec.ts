import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { poolSummary } from '@/test/customPools'
import type { SubscriptionUsage } from '@/composables/useSubscription'
import DashboardPlanBlock from './DashboardPlanBlock.vue'

function usage(overrides: Partial<SubscriptionUsage> = {}): SubscriptionUsage {
  return {
    plan_code: 'custom',
    plan_name: 'Custom',
    notifications_used: 250,
    notification_limit: 1000,
    remaining: 750,
    usage_percentage: 25,
    is_unlimited: false,
    shows_used: 2,
    shows_limit: 0,
    is_active: true,
    custom_pool: poolSummary(),
    ...overrides,
  }
}

function mountBlock(u: SubscriptionUsage) {
  return mount(DashboardPlanBlock, {
    props: { usage: u, loading: false, error: false },
    global: { plugins: [i18n] },
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

describe('DashboardPlanBlock (Custom)', () => {
  it('cupo anual compartido y vencimiento', () => {
    const w = mountBlock(usage())
    expect(w.get('[data-testid="plan-messages"]').text()).toContain('250')
    expect(w.text()).toContain('Cupo anual compartido')
    expect(w.get('[data-testid="plan-custom-until"]').text()).toBe(
      'Vence el 2 de diciembre de 2027'
    )
  })

  it('vencido: sin barra y con aviso', () => {
    const w = mountBlock(
      usage({
        notifications_used: 0,
        notification_limit: 0,
        usage_percentage: 0,
        custom_pool: poolSummary({ state: 'expired' }),
      })
    )
    expect(w.find('[role="progressbar"]').exists()).toBe(false)
    expect(w.get('[data-testid="plan-custom-problem"]').text()).toBe(
      'Tu plan Custom venció el 2 de diciembre de 2027: no se envía ningún WhatsApp hasta que lo renueves.'
    )
  })
})
